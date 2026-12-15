-- SantaShield · esquema relacional en PostgreSQL 16.
-- Idempotente: se puede volver a ejecutar sin perder datos.
--
-- catalogo    pais 1─N ciudad 1─N solicitud N─1 regalo, solicitud N─1 estado_entrega
-- referencia  última versión AUTORIZADA de cada solicitud (fuente de verdad)
-- operativa   lo que se usa a diario. FK 1 a 1 hacia referencia: no puede existir
--             una solicitud operativa sin su referencia.
-- auditoria   cada INSERT/UPDATE/DELETE de operativa, con el rol que lo hizo.
--
-- Mínimo privilegio con roles de base de datos (no solo en el código):
--   santa_gestion       escribe operativa y referencia en la misma transacción
--   santa_recuperacion  lee referencia, solo repara operativa
--   santa_ensayo        solo puede tocar NAV-0001 y NAV-0013 (Row Level Security)
--   santa_monitor       solo lectura

CREATE SCHEMA IF NOT EXISTS catalogo;
CREATE SCHEMA IF NOT EXISTS referencia;
CREATE SCHEMA IF NOT EXISTS operativa;
CREATE SCHEMA IF NOT EXISTS auditoria;

CREATE TABLE IF NOT EXISTS catalogo.pais (
  id     smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nombre varchar(100) NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS catalogo.ciudad (
  id      integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  pais_id smallint NOT NULL REFERENCES catalogo.pais(id),
  nombre  varchar(100) NOT NULL,
  UNIQUE (pais_id, nombre)
);

CREATE TABLE IF NOT EXISTS catalogo.regalo (
  id     integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nombre varchar(200) NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS catalogo.estado_entrega (
  codigo varchar(30) PRIMARY KEY,
  orden  smallint NOT NULL UNIQUE
);
INSERT INTO catalogo.estado_entrega (codigo, orden) VALUES
  ('Pendiente', 1), ('En preparacion', 2), ('Listo para envio', 3), ('Enviado', 4), ('Entregado', 5)
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS referencia.solicitud (
  id_solicitud    varchar(12) PRIMARY KEY CHECK (id_solicitud ~ '^NAV-[0-9]{4,8}$'),
  nombre          varchar(100),
  apellido        varchar(100),
  edad            smallint CHECK (edad BETWEEN 0 AND 120),
  ciudad_id       integer REFERENCES catalogo.ciudad(id),
  regalo_id       integer REFERENCES catalogo.regalo(id),
  cantidad        smallint CHECK (cantidad BETWEEN 1 AND 999),
  fecha_solicitud date,
  estado_entrega  varchar(30) REFERENCES catalogo.estado_entrega(codigo),
  revision        integer NOT NULL CHECK (revision >= 1),
  cancelada       boolean NOT NULL DEFAULT false,
  -- Una cancelación autorizada conserva solo el código y la revisión.
  CHECK (cancelada OR (nombre IS NOT NULL AND apellido IS NOT NULL AND edad IS NOT NULL
         AND ciudad_id IS NOT NULL AND regalo_id IS NOT NULL AND cantidad IS NOT NULL
         AND fecha_solicitud IS NOT NULL AND estado_entrega IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS operativa.solicitud (
  id_solicitud    varchar(12) PRIMARY KEY
                  REFERENCES referencia.solicitud(id_solicitud) DEFERRABLE INITIALLY DEFERRED,
  nombre          varchar(100) NOT NULL,
  apellido        varchar(100) NOT NULL,
  edad            smallint NOT NULL CHECK (edad BETWEEN 0 AND 120),
  ciudad_id       integer NOT NULL REFERENCES catalogo.ciudad(id),
  regalo_id       integer NOT NULL REFERENCES catalogo.regalo(id),
  cantidad        smallint NOT NULL CHECK (cantidad BETWEEN 1 AND 999),
  fecha_solicitud date NOT NULL,
  estado_entrega  varchar(30) NOT NULL REFERENCES catalogo.estado_entrega(codigo),
  revision        integer NOT NULL CHECK (revision >= 1)
);
CREATE INDEX IF NOT EXISTS solicitud_estado_idx ON operativa.solicitud (estado_entrega);

CREATE TABLE IF NOT EXISTS auditoria.cambio (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  momento      timestamptz NOT NULL DEFAULT now(),
  rol          text NOT NULL,
  operacion    text NOT NULL,
  id_solicitud varchar(12) NOT NULL,
  antes        jsonb,
  despues      jsonb
);
CREATE INDEX IF NOT EXISTS cambio_momento_idx ON auditoria.cambio (momento DESC);

-- El registro de auditoría lo escribe un disparador con privilegios del dueño:
-- ningún rol de la aplicación puede escribir ni borrar en auditoria.cambio.
CREATE OR REPLACE FUNCTION auditoria.registrar() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  INSERT INTO auditoria.cambio (rol, operacion, id_solicitud, antes, despues)
  VALUES (session_user, TG_OP, COALESCE(NEW.id_solicitud, OLD.id_solicitud),
          CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END,
          CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END);
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS auditar ON operativa.solicitud;
CREATE TRIGGER auditar AFTER INSERT OR UPDATE OR DELETE ON operativa.solicitud
  FOR EACH ROW EXECUTE FUNCTION auditoria.registrar();

-- Vistas planas con los nombres de campo del contrato de la API.
CREATE OR REPLACE VIEW referencia.v_solicitud WITH (security_invoker = true) AS
  SELECT s.id_solicitud, s.nombre, s.apellido, s.edad, p.nombre AS pais, c.nombre AS ciudad,
         r.nombre AS regalo, s.cantidad, to_char(s.fecha_solicitud, 'YYYY-MM-DD') AS fecha_solicitud,
         s.estado_entrega, s.revision, s.cancelada
  FROM referencia.solicitud s
  LEFT JOIN catalogo.ciudad c ON c.id = s.ciudad_id
  LEFT JOIN catalogo.pais p ON p.id = c.pais_id
  LEFT JOIN catalogo.regalo r ON r.id = s.regalo_id;

CREATE OR REPLACE VIEW operativa.v_solicitud WITH (security_invoker = true) AS
  SELECT s.id_solicitud, s.nombre, s.apellido, s.edad, p.nombre AS pais, c.nombre AS ciudad,
         r.nombre AS regalo, s.cantidad, to_char(s.fecha_solicitud, 'YYYY-MM-DD') AS fecha_solicitud,
         s.estado_entrega, s.revision
  FROM operativa.solicitud s
  JOIN catalogo.ciudad c ON c.id = s.ciudad_id
  JOIN catalogo.pais p ON p.id = c.pais_id
  JOIN catalogo.regalo r ON r.id = s.regalo_id;

-- Roles y permisos -------------------------------------------------------------
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['santa_gestion','santa_recuperacion','santa_ensayo','santa_monitor'] LOOP
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('CREATE ROLE %I LOGIN', r);
    END IF;
  END LOOP;
END $$;

REVOKE ALL ON SCHEMA catalogo, referencia, operativa, auditoria FROM PUBLIC;
GRANT USAGE ON SCHEMA catalogo, referencia, operativa
  TO santa_gestion, santa_recuperacion, santa_ensayo, santa_monitor;
GRANT USAGE ON SCHEMA auditoria TO santa_monitor;
GRANT SELECT ON ALL TABLES IN SCHEMA catalogo
  TO santa_gestion, santa_recuperacion, santa_ensayo, santa_monitor;
GRANT INSERT, UPDATE ON catalogo.pais, catalogo.ciudad, catalogo.regalo TO santa_gestion;

GRANT SELECT, INSERT, UPDATE ON referencia.solicitud TO santa_gestion;
GRANT SELECT ON referencia.solicitud, referencia.v_solicitud
  TO santa_recuperacion, santa_monitor, santa_gestion;

GRANT SELECT, INSERT, UPDATE, DELETE ON operativa.solicitud TO santa_gestion;
GRANT SELECT, INSERT, UPDATE ON operativa.solicitud TO santa_recuperacion;
GRANT SELECT, UPDATE, DELETE ON operativa.solicitud TO santa_ensayo;
GRANT SELECT ON operativa.solicitud TO santa_monitor;
GRANT SELECT ON operativa.v_solicitud
  TO santa_gestion, santa_recuperacion, santa_ensayo, santa_monitor;
GRANT SELECT ON auditoria.cambio TO santa_monitor;

-- Row Level Security: el rol de ensayo solo ve y modifica las dos cartas del ensayo.
ALTER TABLE operativa.solicitud ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS completo ON operativa.solicitud;
DROP POLICY IF EXISTS ensayo ON operativa.solicitud;
CREATE POLICY completo ON operativa.solicitud
  TO santa_gestion, santa_recuperacion, santa_monitor USING (true) WITH CHECK (true);
CREATE POLICY ensayo ON operativa.solicitud TO santa_ensayo
  USING (id_solicitud IN ('NAV-0001', 'NAV-0013'))
  WITH CHECK (id_solicitud IN ('NAV-0001', 'NAV-0013'));

package com.santashield.watch

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.text.InputType
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.util.concurrent.Executors

class MainActivity : Activity() {
    private lateinit var api: SantaApi
    private val worker = Executors.newSingleThreadExecutor()

    private lateinit var txtStatus: TextView
    private lateinit var txtFeedback: TextView
    private lateinit var btnAttack: Button
    private lateinit var btnRecover: Button
    private lateinit var btnReset: Button
    private lateinit var btnMode: TextView
    private lateinit var btnAuth: TextView

    private var busy = false
    private var lastIssueIds: List<String> = emptyList()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        api = SantaApi(this)
        txtStatus = findViewById(R.id.txt_status)
        txtFeedback = findViewById(R.id.txt_feedback)
        btnAttack = findViewById(R.id.btn_attack)
        btnRecover = findViewById(R.id.btn_recover)
        btnReset = findViewById(R.id.btn_reset)
        btnMode = findViewById(R.id.btn_mode)
        btnAuth = findViewById(R.id.btn_auth)

        findViewById<ScrollView>(R.id.scroll_root).requestFocus()

        txtStatus.setOnClickListener { refreshAudit() }
        btnAttack.setOnClickListener { runSabotage() }
        btnRecover.setOnClickListener { runRecover() }
        btnReset.setOnClickListener { runReset() }
        btnMode.setOnClickListener { toggleMode() }
        btnAuth.setOnClickListener { openLoginDialog() }

        updateHeaderUi()
        handleIntentExtras(intent)
    }

    override fun onNewIntent(intent: Intent?) {
        super.onNewIntent(intent)
        if (intent != null) handleIntentExtras(intent)
    }

    override fun onDestroy() {
        worker.shutdownNow()
        super.onDestroy()
    }

    private fun handleIntentExtras(intent: Intent) {
        val mode = intent.getStringExtra("mode")
        if (mode == "local") {
            api.isLocal = true
            intent.getStringExtra("local_url")?.let { api.localBaseUrl = it }
            updateHeaderUi()
            refreshAudit()
            return
        } else if (mode == "aws") {
            api.isLocal = false
            updateHeaderUi()
        }

        val user = intent.getStringExtra("user")
        val pass = intent.getStringExtra("pass")
        if (!user.isNullOrBlank() && !pass.isNullOrBlank()) {
            api.isLocal = false
            updateHeaderUi()
            doLogin(user, pass)
        } else if (api.hasSession) {
            refreshAudit()
        } else {
            showNeedsLogin()
        }
    }

    private fun updateHeaderUi() {
        btnMode.text = if (api.isLocal) "LOCAL" else "AWS"
        btnAuth.text = when {
            api.isLocal -> "IP local"
            !api.username.isNullOrBlank() -> "Sesión: ${api.username}"
            else -> "Iniciar sesión"
        }
    }

    private fun setBusy(loading: Boolean, label: String? = null) {
        busy = loading
        btnAttack.isEnabled = !loading
        btnRecover.isEnabled = !loading
        btnReset.isEnabled = !loading
        btnAttack.alpha = if (loading) 0.6f else 1f
        if (label != null) txtFeedback.text = label
    }

    private fun showNeedsLogin() {
        txtStatus.setBackgroundResource(R.drawable.pill_alert)
        txtStatus.setTextColor(Color.parseColor("#FFD1B8"))
        txtStatus.text = "● Sin sesión AWS"
        txtFeedback.text = "Toca «Iniciar sesión» abajo"
    }

    private fun refreshAudit(silentFeedback: Boolean = false) {
        if (busy) return
        if (!api.hasSession) {
            showNeedsLogin()
            return
        }
        setBusy(true, if (silentFeedback) null else "Verificando integridad…")
        worker.execute {
            try {
                val state = api.audit()
                runOnUiThread {
                    applyAudit(state, showOkFeedback = !silentFeedback)
                    setBusy(false)
                }
            } catch (e: Exception) {
                runOnUiThread {
                    setBusy(false)
                    showError(e)
                }
            }
        }
    }

    private fun applyAudit(state: AuditState, showOkFeedback: Boolean) {
        lastIssueIds = state.issueIds
        if (state.issuesCount > 0 || !state.merkleMatch) {
            txtStatus.setBackgroundResource(R.drawable.pill_alert)
            txtStatus.setTextColor(Color.parseColor("#FFD1B8"))
            val word = if (state.issuesCount == 1) "diferencia" else "diferencias"
            txtStatus.text = "● ${state.issuesCount} $word"
            if (showOkFeedback) {
                txtFeedback.text = "Incidente activo (${state.matching}/${state.expected})"
            }
        } else {
            txtStatus.setBackgroundResource(R.drawable.pill_ok)
            txtStatus.setTextColor(Color.parseColor("#91E8CC"))
            txtStatus.text = "● ${state.matching} / ${state.expected} OK"
            if (showOkFeedback) {
                txtFeedback.text = "Raíz Merkle verificada"
            }
        }
    }

    private fun runSabotage() {
        if (busy) return
        if (!api.hasSession) {
            openLoginDialog()
            return
        }
        setBusy(true, "Lanzando ataque del Grinch…")
        worker.execute {
            try {
                api.sabotage()
                val state = api.audit()
                runOnUiThread {
                    vibrateDouble()
                    applyAudit(state, showOkFeedback = false)
                    txtFeedback.text = "Sabotaje activo: NAV-0001 carbón · NAV-0013 borrada"
                    setBusy(false)
                }
            } catch (e: Exception) {
                runOnUiThread {
                    vibrateShort()
                    setBusy(false)
                    showError(e)
                }
            }
        }
    }

    private fun runRecover() {
        if (busy) return
        if (!api.hasSession) {
            openLoginDialog()
            return
        }
        setBusy(true, "Recuperando desde referencia…")
        worker.execute {
            try {
                val ids = if (lastIssueIds.isNotEmpty()) lastIssueIds else api.audit().issueIds
                if (ids.isEmpty()) {
                    runOnUiThread {
                        vibrateShort()
                        txtFeedback.text = "No hay cartas por recuperar"
                        setBusy(false)
                    }
                    return@execute
                }
                val repaired = api.recover(ids)
                val state = api.audit()
                runOnUiThread {
                    vibrateShort()
                    applyAudit(state, showOkFeedback = false)
                    txtFeedback.text = "Recuperadas $repaired cartas · integridad OK"
                    setBusy(false)
                }
            } catch (e: Exception) {
                runOnUiThread {
                    setBusy(false)
                    showError(e)
                }
            }
        }
    }

    private fun runReset() {
        if (busy) return
        if (!api.hasSession) {
            openLoginDialog()
            return
        }
        setBusy(true, "Reiniciando lote de ensayo…")
        worker.execute {
            try {
                api.resetPractice()
                val state = api.audit()
                runOnUiThread {
                    vibrateShort()
                    applyAudit(state, showOkFeedback = false)
                    txtFeedback.text = "Lote reiniciado (NAV-0001/13/14)"
                    setBusy(false)
                }
            } catch (e: Exception) {
                runOnUiThread {
                    setBusy(false)
                    showError(e)
                }
            }
        }
    }

    private fun toggleMode() {
        if (busy) return
        api.isLocal = !api.isLocal
        updateHeaderUi()
        vibrateShort()
        if (api.hasSession) refreshAudit() else showNeedsLogin()
    }

    private fun openLoginDialog() {
        if (api.isLocal) {
            val input = EditText(this).apply {
                setText(api.localBaseUrl)
                hint = "http://192.168.100.156:8765"
            }
            AlertDialog.Builder(this)
                .setTitle("Servidor local")
                .setView(input)
                .setPositiveButton("Guardar") { _, _ ->
                    val url = input.text.toString().trim()
                    if (url.startsWith("http")) {
                        api.localBaseUrl = url
                        refreshAudit()
                    }
                }
                .setNegativeButton("Cancelar", null)
                .show()
            return
        }

        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(24, 12, 24, 8)
        }
        val userInput = EditText(this).apply {
            hint = "Usuario admin"
            setText(api.username ?: "")
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD
        }
        val passInput = EditText(this).apply {
            hint = "Contraseña"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
        }
        box.addView(userInput)
        box.addView(passInput)

        AlertDialog.Builder(this)
            .setTitle("Acceso AWS")
            .setView(box)
            .setPositiveButton("Entrar") { _, _ ->
                doLogin(userInput.text.toString(), passInput.text.toString())
            }
            .setNegativeButton("Cancelar", null)
            .show()
    }

    private fun doLogin(user: String, pass: String) {
        setBusy(true, "Iniciando sesión en AWS…")
        worker.execute {
            try {
                val name = api.login(user, pass)
                val state = api.audit()
                runOnUiThread {
                    vibrateShort()
                    updateHeaderUi()
                    applyAudit(state, showOkFeedback = false)
                    txtFeedback.text = "Conectado como $name"
                    setBusy(false)
                }
            } catch (e: Exception) {
                runOnUiThread {
                    setBusy(false)
                    showError(e)
                }
            }
        }
    }

    private fun showError(e: Exception) {
        updateHeaderUi()
        txtFeedback.text = e.message ?: "Error de conexión"
        if (e is ApiException && e.status == 401) {
            showNeedsLogin()
        }
    }

    private fun vibrateShort() {
        vibrate(longArrayOf(0, 45))
    }

    private fun vibrateDouble() {
        vibrate(longArrayOf(0, 60, 70, 90))
    }

    private fun vibrate(pattern: LongArray) {
        try {
            val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                getSystemService(VibratorManager::class.java)?.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                getSystemService(VIBRATOR_SERVICE) as? Vibrator
            }
            vibrator?.vibrate(VibrationEffect.createWaveform(pattern, -1))
        } catch (_: Exception) {
            // Sin vibrador disponible.
        }
    }
}

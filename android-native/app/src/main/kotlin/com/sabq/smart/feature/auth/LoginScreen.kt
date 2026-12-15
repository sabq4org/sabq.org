package com.sabq.smart.feature.auth

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.filled.AlternateEmail
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.PhoneIphone
import androidx.compose.material.icons.outlined.MarkEmailRead
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import com.sabq.smart.R
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.sabq.smart.ui.components.PrimaryCTAButton
import com.sabq.smart.ui.components.SurfaceCard
import com.sabq.smart.ui.theme.SabqTheme
import kotlinx.coroutines.delay

private enum class LoginMode { Phone, Email }
private enum class PhoneStep { Number, Code }

@Composable
fun LoginScreen(
    viewModel: AuthViewModel = hiltViewModel(),
    onBack: () -> Unit,
    onAuthenticated: () -> Unit,
    onForgotPasswordClick: () -> Unit = {},
    onSmartSignUpClick: () -> Unit = {},
) {
    val form by viewModel.form.collectAsStateWithLifecycle()
    val resend by viewModel.resend.collectAsStateWithLifecycle()
    val currentUser by viewModel.currentUser.collectAsStateWithLifecycle()

    var mode by remember { mutableStateOf(LoginMode.Phone) }
    var identifier by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var awaitingName by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) { viewModel.resetForm() }

    LaunchedEffect(form) {
        val success = form as? AuthFormState.Success ?: return@LaunchedEffect
        if (success.user.needsDisplayName) {
            awaitingName = true
        } else {
            onAuthenticated()
        }
    }

    // بعد حفظ الاسم من الشاشة الإلزامية — أغلق الدخول.
    LaunchedEffect(currentUser?.firstName, awaitingName) {
        if (awaitingName && currentUser != null && !currentUser!!.needsDisplayName) {
            onAuthenticated()
        }
    }

    if (awaitingName) {
        CompleteNameScreen(
            onDone = onAuthenticated,
            phoneHint = currentUser?.phone,
        )
        return
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(SabqTheme.colors.background)
            .statusBarsPadding()
            .imePadding()
            .verticalScroll(rememberScrollState())
            .padding(
                start = SabqTheme.dimens.screenPaddingH,
                end = SabqTheme.dimens.screenPaddingH,
                top = 24.dp,
                bottom = 48.dp,
            ),
        verticalArrangement = Arrangement.spacedBy(20.dp),
    ) {
        Box(
            modifier = Modifier
                .size(40.dp)
                .clip(CircleShape)
                .background(SabqTheme.colors.surface)
                .clickable { onBack() },
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = Icons.AutoMirrored.Filled.ArrowForward,
                contentDescription = "رجوع",
                tint = SabqTheme.colors.ink,
                modifier = Modifier.size(18.dp),
            )
        }

        // رأس iOS LoginSheet: الشعار ثم «تسجيل الدخول» ثم سطر الفائدة، في الوسط.
        Column(
            modifier = Modifier.fillMaxWidth(),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Image(
                painter = painterResource(id = R.drawable.sabq_logo),
                contentDescription = "سبق",
                contentScale = ContentScale.Fit,
                modifier = Modifier.height(48.dp),
            )
            Text(
                text = "تسجيل الدخول",
                style = SabqTheme.typography.screenTitle,
                color = SabqTheme.colors.ink,
                textAlign = TextAlign.Center,
            )
            Text(
                text = "احفظ أخبارك وتابع اهتماماتك على كل أجهزتك.",
                style = SabqTheme.typography.excerpt,
                color = SabqTheme.colors.secondaryInk,
                textAlign = TextAlign.Center,
            )
        }

        val twoFactor = form as? AuthFormState.Requires2FA

        if (twoFactor == null) {
            LoginModeTabs(
                mode = mode,
                onSelect = {
                    viewModel.resetForm()
                    mode = it
                },
            )
        }

        SurfaceCard {
            if (twoFactor != null) {
                TwoFactorSection(viewModel = viewModel, state = twoFactor)
            } else {
                when (mode) {
                    LoginMode.Phone -> PhoneLoginSection(viewModel = viewModel, form = form)
                    LoginMode.Email -> EmailLoginSection(
                        viewModel = viewModel,
                        form = form,
                        resend = resend,
                        identifier = identifier,
                        onIdentifierChange = { identifier = it },
                        password = password,
                        onPasswordChange = { password = it },
                        onForgotPasswordClick = onForgotPasswordClick,
                    )
                }
            }
        }

        if (twoFactor == null) {
            // مثل iOS: «أو» ثم زر Google (لا Apple على أندرويد، انظر SocialAuthButtons).
            SocialAuthButtons(viewModel = viewModel)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 44.dp)
                    .clickable { onSmartSignUpClick() },
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(
                    imageVector = Icons.Filled.AutoAwesome,
                    contentDescription = null,
                    tint = SabqTheme.colors.primaryEnd,
                    modifier = Modifier.size(14.dp),
                )
                Box(modifier = Modifier.width(6.dp))
                Text(
                    text = "ليس لديك حساب؟ ابدأ التسجيل مع SABQ AI",
                    style = SabqTheme.typography.chipLabel,
                    color = SabqTheme.colors.primaryEnd,
                )
            }
        }
    }
}

/**
 * خطوة المصادقة الثنائية (TOTP). تظهر بعد قبول كلمة المرور عندما يكون
 * الحساب مفعّلًا 2FA. تدعم إدخال رمز 6 خانات من تطبيق المصادقة أو التبديل
 * لإدخال «رمز احتياطي». عند الرمز الخاطئ يبقى التحدّي حيًّا مع رسالة خطأ
 * دون العودة لخطوة كلمة المرور. مطابقة لتدفّق iOS `verifyTwoFactor`.
 */
@Composable
private fun TwoFactorSection(
    viewModel: AuthViewModel,
    state: AuthFormState.Requires2FA,
) {
    var code by remember { mutableStateOf("") }
    var backupCode by remember { mutableStateOf("") }
    var useBackup by remember { mutableStateOf(false) }

    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(
                imageVector = Icons.Filled.Lock,
                contentDescription = null,
                tint = SabqTheme.colors.primaryEnd,
                modifier = Modifier.size(18.dp),
            )
            Text(
                text = "التحقق بخطوتين",
                style = SabqTheme.typography.chipLabel.copy(fontWeight = FontWeight.Bold),
                color = SabqTheme.colors.ink,
                modifier = Modifier.padding(start = 6.dp),
            )
        }

        Text(
            text = if (useBackup) {
                "أدخل أحد رموزك الاحتياطية لإكمال تسجيل الدخول."
            } else {
                "أدخل الرمز المكوّن من ٦ أرقام من تطبيق المصادقة."
            },
            style = SabqTheme.typography.meta,
            color = SabqTheme.colors.secondaryInk,
            modifier = Modifier.fillMaxWidth(),
            textAlign = TextAlign.Center,
        )

        if (useBackup) {
            FormField(
                icon = Icons.Filled.Lock,
                placeholder = "الرمز الاحتياطي",
                value = backupCode,
                onValueChange = { backupCode = it.trim() },
                keyboardType = KeyboardType.Text,
                imeAction = ImeAction.Done,
                onSubmit = { viewModel.verifyTwoFactor(code = null, backupCode = backupCode) },
            )
        } else {
            OtpBoxes(
                code = code,
                onCodeChange = { code = it },
                onComplete = { viewModel.verifyTwoFactor(code = it, backupCode = null) },
            )
        }

        Text(
            text = if (useBackup) "استخدام رمز التطبيق بدلاً من ذلك" else "استخدام رمز احتياطي",
            style = SabqTheme.typography.chipLabel.copy(fontWeight = FontWeight.Bold),
            color = SabqTheme.colors.primaryEnd,
            modifier = Modifier
                .fillMaxWidth()
                .clickable {
                    useBackup = !useBackup
                    code = ""
                    backupCode = ""
                },
            textAlign = TextAlign.Center,
        )

        if (state.error != null) {
            Text(
                text = state.error,
                style = SabqTheme.typography.meta,
                color = SabqTheme.colors.coral,
                modifier = Modifier.fillMaxWidth(),
                textAlign = TextAlign.Center,
            )
        }

        if (state.submitting) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center) {
                CircularProgressIndicator(
                    color = SabqTheme.colors.primaryEnd,
                    strokeWidth = 2.dp,
                    modifier = Modifier.size(22.dp),
                )
            }
        } else {
            PrimaryCTAButton(
                title = "تحقّق ودخول",
                icon = Icons.AutoMirrored.Filled.ArrowForward,
                enabled = if (useBackup) backupCode.isNotBlank() else code.length == 6,
                onClick = {
                    if (useBackup) {
                        viewModel.verifyTwoFactor(code = null, backupCode = backupCode)
                    } else {
                        viewModel.verifyTwoFactor(code = code, backupCode = null)
                    }
                },
            )
        }

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 40.dp)
                .clip(RoundedCornerShape(8.dp))
                .clickable { viewModel.cancelTwoFactor() },
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = "رجوع لتسجيل الدخول",
                style = SabqTheme.typography.meta,
                color = SabqTheme.colors.secondaryInk,
            )
        }
    }
}

@Composable
private fun LoginModeTabs(mode: LoginMode, onSelect: (LoginMode) -> Unit) {
    val shape = RoundedCornerShape(SabqTheme.dimens.chipRadius)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(SabqTheme.colors.paleFill)
            .padding(4.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        ModeTab(
            title = "الجوال",
            icon = Icons.Filled.PhoneIphone,
            active = mode == LoginMode.Phone,
            onClick = { onSelect(LoginMode.Phone) },
            modifier = Modifier.weight(1f),
        )
        ModeTab(
            title = "البريد الإلكتروني",
            icon = Icons.Filled.AlternateEmail,
            active = mode == LoginMode.Email,
            onClick = { onSelect(LoginMode.Email) },
            modifier = Modifier.weight(1f),
        )
    }
}

@Composable
private fun ModeTab(
    title: String,
    icon: ImageVector,
    active: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val shape = RoundedCornerShape(SabqTheme.dimens.chipRadius - 2.dp)
    Row(
        modifier = modifier
            .height(38.dp)
            .clip(shape)
            .background(if (active) SabqTheme.colors.primaryEnd else androidx.compose.ui.graphics.Color.Transparent)
            .clickable(onClick = onClick)
            .padding(horizontal = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = if (active) androidx.compose.ui.graphics.Color.White else SabqTheme.colors.secondaryInk,
            modifier = Modifier.size(14.dp),
        )
        Text(
            text = title,
            style = SabqTheme.typography.chipLabel.copy(fontWeight = FontWeight.Bold),
            color = if (active) androidx.compose.ui.graphics.Color.White else SabqTheme.colors.secondaryInk,
            modifier = Modifier.padding(start = 6.dp),
        )
    }
}

@Composable
private fun EmailLoginSection(
    viewModel: AuthViewModel,
    form: AuthFormState,
    resend: ResendActivationState,
    identifier: String,
    onIdentifierChange: (String) -> Unit,
    password: String,
    onPasswordChange: (String) -> Unit,
    onForgotPasswordClick: () -> Unit,
) {
    FormField(
        icon = Icons.Filled.AlternateEmail,
        placeholder = "البريد الإلكتروني أو الجوال",
        value = identifier,
        onValueChange = onIdentifierChange,
        keyboardType = KeyboardType.Email,
        imeAction = ImeAction.Next,
    )
    FormField(
        icon = Icons.Filled.Lock,
        placeholder = "كلمة المرور",
        value = password,
        onValueChange = onPasswordChange,
        keyboardType = KeyboardType.Password,
        imeAction = ImeAction.Done,
        isPassword = true,
        onSubmit = { viewModel.loginWithCredentials(identifier, password) },
    )

    CredentialsErrorBlock(form = form, resend = resend, onResend = { viewModel.resendActivation() })

    if (form is AuthFormState.Submitting) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.Center,
        ) {
            CircularProgressIndicator(
                color = SabqTheme.colors.primaryEnd,
                strokeWidth = 2.dp,
                modifier = Modifier.size(22.dp),
            )
        }
    } else {
        PrimaryCTAButton(
            title = "تسجيل الدخول",
            icon = Icons.AutoMirrored.Filled.ArrowForward,
            onClick = { viewModel.loginWithCredentials(identifier, password) },
        )
    }

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 40.dp)
            .clip(RoundedCornerShape(8.dp))
            .clickable { onForgotPasswordClick() },
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = "نسيت كلمة المرور؟",
            style = SabqTheme.typography.meta,
            color = SabqTheme.colors.secondaryInk,
        )
    }
}

@Composable
private fun PhoneLoginSection(viewModel: AuthViewModel, form: AuthFormState) {
    var step by remember { mutableStateOf(PhoneStep.Number) }
    var number by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    var resendSeconds by remember { mutableIntStateOf(0) }

    // يحذف بادئات 00966/966/0 قبل القص — من يكتب رقمه بالصيغة المحلية المعتادة
    // (05XXXXXXXX) كان يُقص إلى 9 خانات بصفره فيبقى الزر معطلًا بصمت.
    val normalized = number.filter { it.isDigit() }
        .removePrefix("00966")
        .removePrefix("966")
        .removePrefix("0")
        .take(9)
    val phoneValid = normalized.length == 9 && normalized.startsWith("5")
    val e164Display = "+966 $normalized"
    val submitting = form is AuthFormState.Submitting

    LaunchedEffect(resendSeconds) {
        if (resendSeconds > 0) {
            delay(1_000)
            resendSeconds -= 1
        }
    }

    when (step) {
        PhoneStep.Number -> {
            PhoneNumberField(
                number = number,
                // سقف 14 لا 9: يستوعب 00966 + 9 خانات؛ حذف البادئات يتم في normalized —
                // القص المبكر إلى 9 كان يبتلع آخر خانة لمن يكتب 05XXXXXXXX.
                onNumberChange = { number = it.filter { c -> c.isDigit() }.take(14) },
            )
            Text(
                text = "سنرسل رمز تحقّق برسالة نصية إلى جوالك.",
                style = SabqTheme.typography.meta,
                color = SabqTheme.colors.tertiaryInk,
                modifier = Modifier.fillMaxWidth(),
                textAlign = TextAlign.Center,
            )
            if (form is AuthFormState.Error) {
                Text(
                    text = form.message,
                    style = SabqTheme.typography.meta,
                    color = SabqTheme.colors.coral,
                    modifier = Modifier.fillMaxWidth(),
                    textAlign = TextAlign.Center,
                )
            }
            if (submitting) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center) {
                    CircularProgressIndicator(
                        color = SabqTheme.colors.primaryEnd,
                        strokeWidth = 2.dp,
                        modifier = Modifier.size(22.dp),
                    )
                }
            } else {
                PrimaryCTAButton(
                    title = "أرسل رمز التحقق",
                    icon = Icons.AutoMirrored.Filled.ArrowForward,
                    enabled = phoneValid,
                    onClick = {
                        viewModel.sendPhoneCode(normalized) { ok, _ ->
                            if (ok) {
                                step = PhoneStep.Code
                                resendSeconds = 60
                            }
                        }
                    },
                )
            }
        }
        PhoneStep.Code -> {
            Text(
                text = "أدخل رمز التحقق",
                style = SabqTheme.typography.chipLabel.copy(fontWeight = FontWeight.Bold),
                color = SabqTheme.colors.ink,
                modifier = Modifier.fillMaxWidth(),
                textAlign = TextAlign.Center,
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "أُرسل إلى ",
                    style = SabqTheme.typography.meta,
                    color = SabqTheme.colors.secondaryInk,
                )
                androidx.compose.runtime.CompositionLocalProvider(
                    LocalLayoutDirection provides LayoutDirection.Ltr,
                ) {
                    Text(
                        text = e164Display,
                        style = SabqTheme.typography.meta,
                        color = SabqTheme.colors.secondaryInk,
                    )
                }
                Text(
                    text = " تعديل",
                    style = SabqTheme.typography.meta.copy(fontWeight = FontWeight.Bold),
                    color = SabqTheme.colors.primaryEnd,
                    modifier = Modifier.clickable {
                        step = PhoneStep.Number
                        code = ""
                        viewModel.resetForm()
                    },
                )
            }

            OtpBoxes(
                code = code,
                onCodeChange = { code = it },
                onComplete = { viewModel.verifyPhoneCode(normalized, it) },
            )

            if (resendSeconds > 0) {
                Text(
                    text = "إعادة الإرسال خلال $resendSeconds ثانية",
                    style = SabqTheme.typography.meta,
                    color = SabqTheme.colors.tertiaryInk,
                    modifier = Modifier.fillMaxWidth(),
                    textAlign = TextAlign.Center,
                )
            } else {
                Text(
                    text = "إعادة إرسال الرمز",
                    style = SabqTheme.typography.chipLabel.copy(fontWeight = FontWeight.Bold),
                    color = SabqTheme.colors.primaryEnd,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable(enabled = !submitting) {
                            viewModel.sendPhoneCode(normalized) { ok, _ ->
                                if (ok) resendSeconds = 60
                            }
                        },
                    textAlign = TextAlign.Center,
                )
            }

            if (form is AuthFormState.Error) {
                Text(
                    text = form.message,
                    style = SabqTheme.typography.meta,
                    color = SabqTheme.colors.coral,
                    modifier = Modifier.fillMaxWidth(),
                    textAlign = TextAlign.Center,
                )
            }

            if (submitting) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center) {
                    CircularProgressIndicator(
                        color = SabqTheme.colors.primaryEnd,
                        strokeWidth = 2.dp,
                        modifier = Modifier.size(22.dp),
                    )
                }
            } else {
                PrimaryCTAButton(
                    title = "تحقّق ودخول",
                    icon = Icons.AutoMirrored.Filled.ArrowForward,
                    enabled = code.length == 6,
                    onClick = { viewModel.verifyPhoneCode(normalized, code) },
                )
            }
        }
    }
}

@Composable
private fun PhoneNumberField(number: String, onNumberChange: (String) -> Unit) {
    val shape = RoundedCornerShape(SabqTheme.dimens.chipRadius)
    androidx.compose.runtime.CompositionLocalProvider(
        LocalLayoutDirection provides LayoutDirection.Ltr,
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(shape)
                .background(SabqTheme.colors.paleFill.copy(alpha = 0.7f), shape)
                .border(BorderStroke(0.5.dp, SabqTheme.colors.outline), shape)
                .padding(horizontal = 14.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(text = "🇸🇦", fontSize = 16.sp)
            Text(
                text = "+966",
                style = SabqTheme.typography.chipLabel.copy(fontWeight = FontWeight.Bold),
                color = SabqTheme.colors.ink,
            )
            Box(
                modifier = Modifier
                    .width(1.dp)
                    .height(22.dp)
                    .background(SabqTheme.colors.outline),
            )
            Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                if (number.isEmpty()) {
                    Text(
                        text = "5XXXXXXXX",
                        style = SabqTheme.typography.chipLabel,
                        color = SabqTheme.colors.tertiaryInk,
                    )
                }
                BasicTextField(
                    value = number,
                    onValueChange = onNumberChange,
                    singleLine = true,
                    textStyle = SabqTheme.typography.chipLabel.copy(
                        color = SabqTheme.colors.ink,
                        fontWeight = FontWeight.SemiBold,
                    ),
                    cursorBrush = SolidColor(SabqTheme.colors.primaryEnd),
                    keyboardOptions = KeyboardOptions(
                        keyboardType = KeyboardType.Phone,
                        imeAction = ImeAction.Done,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

@Composable
private fun OtpBoxes(
    code: String,
    onCodeChange: (String) -> Unit,
    onComplete: (String) -> Unit,
) {
    val focusRequester = remember { FocusRequester() }
    val length = 6
    LaunchedEffect(Unit) { focusRequester.requestFocus() }

    Box(modifier = Modifier.fillMaxWidth()) {
        BasicTextField(
            value = code,
            onValueChange = { raw ->
                val digits = raw.filter { it.isDigit() }.take(length)
                onCodeChange(digits)
                if (digits.length == length) onComplete(digits)
            },
            singleLine = true,
            keyboardOptions = KeyboardOptions(
                keyboardType = KeyboardType.NumberPassword,
                imeAction = ImeAction.Done,
            ),
            modifier = Modifier
                .fillMaxWidth()
                .height(54.dp)
                .focusRequester(focusRequester),
            textStyle = SabqTheme.typography.chipLabel.copy(
                color = androidx.compose.ui.graphics.Color.Transparent,
            ),
            cursorBrush = SolidColor(androidx.compose.ui.graphics.Color.Transparent),
        )
        androidx.compose.runtime.CompositionLocalProvider(
            LocalLayoutDirection provides LayoutDirection.Ltr,
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { focusRequester.requestFocus() },
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                repeat(length) { i ->
                    val digit = code.getOrNull(i)?.toString().orEmpty()
                    val active = i == code.length
                    val shape = RoundedCornerShape(12.dp)
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .height(54.dp)
                            .clip(shape)
                            .background(SabqTheme.colors.paleFill, shape)
                            .border(
                                BorderStroke(
                                    if (active) 2.dp else 1.dp,
                                    if (active) SabqTheme.colors.primaryEnd else SabqTheme.colors.outline,
                                ),
                                shape,
                            ),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = digit,
                            style = SabqTheme.typography.chipLabel.copy(
                                fontSize = 22.sp,
                                fontWeight = FontWeight.Black,
                            ),
                            color = SabqTheme.colors.ink,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun CredentialsErrorBlock(
    form: AuthFormState,
    resend: ResendActivationState,
    onResend: () -> Unit,
) {
    when (form) {
        is AuthFormState.Error -> Text(
            text = form.message,
            style = SabqTheme.typography.meta,
            color = SabqTheme.colors.coral,
        )
        is AuthFormState.PendingActivation -> Column(
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(
                text = form.message,
                style = SabqTheme.typography.meta,
                color = SabqTheme.colors.coral,
            )
            val isSending = resend is ResendActivationState.Sending
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .border(
                        BorderStroke(1.dp, SabqTheme.colors.coral.copy(alpha = 0.35f)),
                        RoundedCornerShape(8.dp),
                    )
                    .clickable(enabled = !isSending, onClick = onResend)
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                if (isSending) {
                    CircularProgressIndicator(
                        color = SabqTheme.colors.coral,
                        strokeWidth = 2.dp,
                        modifier = Modifier.size(14.dp),
                    )
                } else {
                    Icon(
                        imageVector = Icons.Outlined.MarkEmailRead,
                        contentDescription = null,
                        tint = SabqTheme.colors.coral,
                        modifier = Modifier.size(14.dp),
                    )
                }
                Text(
                    text = "إعادة إرسال رمز التفعيل",
                    style = SabqTheme.typography.chipLabel,
                    color = SabqTheme.colors.coral,
                )
            }
            when (val r = resend) {
                is ResendActivationState.Sent -> Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(
                        imageVector = Icons.Filled.CheckCircle,
                        contentDescription = null,
                        tint = SabqTheme.colors.leaf,
                        modifier = Modifier.size(14.dp),
                    )
                    Text(text = r.message, style = SabqTheme.typography.meta, color = SabqTheme.colors.leaf)
                }
                is ResendActivationState.Error -> Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(
                        imageVector = Icons.Filled.ErrorOutline,
                        contentDescription = null,
                        tint = SabqTheme.colors.coral,
                        modifier = Modifier.size(14.dp),
                    )
                    Text(text = r.message, style = SabqTheme.typography.meta, color = SabqTheme.colors.coral)
                }
                else -> Unit
            }
        }
        else -> Unit
    }
}

@Composable
private fun FormField(
    icon: ImageVector,
    placeholder: String,
    value: String,
    onValueChange: (String) -> Unit,
    keyboardType: KeyboardType = KeyboardType.Text,
    imeAction: ImeAction = ImeAction.Done,
    isPassword: Boolean = false,
    onSubmit: () -> Unit = {},
) {
    val shape = RoundedCornerShape(SabqTheme.dimens.chipRadius)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(SabqTheme.colors.paleFill.copy(alpha = 0.7f), shape)
            .border(BorderStroke(0.5.dp, SabqTheme.colors.outline), shape)
            .padding(horizontal = 14.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = SabqTheme.colors.tertiaryInk,
            modifier = Modifier.size(18.dp),
        )
        Box(
            modifier = Modifier
                .weight(1f)
                .padding(horizontal = 10.dp),
            contentAlignment = Alignment.CenterStart,
        ) {
            if (value.isEmpty()) {
                Text(
                    text = placeholder,
                    style = SabqTheme.typography.chipLabel,
                    color = SabqTheme.colors.tertiaryInk,
                )
            }
            BasicTextField(
                value = value,
                onValueChange = onValueChange,
                singleLine = true,
                textStyle = SabqTheme.typography.chipLabel.copy(color = SabqTheme.colors.ink),
                cursorBrush = SolidColor(SabqTheme.colors.primaryEnd),
                visualTransformation = if (isPassword) {
                    PasswordVisualTransformation()
                } else {
                    androidx.compose.ui.text.input.VisualTransformation.None
                },
                keyboardOptions = KeyboardOptions(keyboardType = keyboardType, imeAction = imeAction),
                keyboardActions = KeyboardActions(onDone = { onSubmit() }, onSearch = { onSubmit() }),
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

# El-Beh El-Bawab

## نظرة عامة

مشروع El-Beh El-Bawab منصة SaaS عربية ثنائية اللغة لإدارة الطلبات والخدمات داخل العمارات والكمبوندات، بواجهة موجهة بنمط RTL. يسمح النظام للسكان بإنشاء طلبات خدمات ومقارنة العروض والتواصل والدفع والتقييم، ويتيح لمقدمي الخدمات استلام الطلبات وإدارة التنفيذ.

النسخة الحالية من المصدر: **4.0.0**.

التقنيات المستخدمة:

- Backend: Python 3.11، FastAPI، Uvicorn، Pydantic وSQLAlchemy
- قاعدة البيانات: SQLite عبر sqlite3 وملف `backend/el_beh_el_bawab.db`
- Frontend: HTML وJavaScript ES Modules وTailwind CSS عبر CDN
- الاتصالات اللحظية: WebSocket
- المصادقة: JWT Bearer Access Tokens
- المساعد الذكي: تكامل اختياري مع n8n عبر HTTP Webhook

## نطاق النظام

### المصادقة والأدوار

- ساكن
- مقدم خدمة
- مدير عمارة
- مدير منصة
- تسجيل الدخول برقم الهاتف أو البريد الإلكتروني
- كلمات مرور مشفرة باستخدام PBKDF2-HMAC-SHA256
- بيانات المستخدم والعمارة مرتبطة بعزل تشغيلي حسب العضوية

### إدارة الطلبات

- إنشـاء طلبات عبر نموذج ديناميكي مقسم إلى فئات
- إنشاء الطلبات بمساعدة الذكاء الاصطناعي باللغة العربية العامية أو الإنجليزية
- معاينة الطلب قبل النشر والتأكيد الصريح من الساكن
- عروض الموردين تتضمن أجرة الخدمة وتكلفة مشتريات تقديرية ووقت وصول وتفاصيل تنفيذ
- قبول العرض وتعيين مقدم الخدمة ثم تتبع دورة التنفيذ بالحالات
- حالات الطلب تشمل النشر، استقبال العروض، التعيين، التحرك، التنفيذ، الإتمام والتأكيد أو الإلغاء والنزاع

### المحادثات والإشعارات

- محادثات مرتبطة بطلب محدد وسكان ومقدم خدمة
- رسائل نصية وصور وتحديثات حالة
- إشعارات داخل التطبيق وتحديثات لحظية عبر WebSocket

### المحفظة والمدفوعات

- فواصل بين أجرة مقدم الخدمة وتكلفة المشتريات والإكرامية
- دعم وسائل دفع: كاش، InstaPay ومحفظة النظام
- رفع إيصال ومراجعة الفاتورة وتحديث حالة المعاملة

### الإدارة والعمارة

- الانضمام للعمارة برمز دعوة
- دعوة وتسجيل مدن وأدوار متعددة داخل نفس العمارة
- إعلانات العمارة ومعلومات الحالة والصيانة
- سجل التقييمات وإدارة المستخدمين والبلاغات والاشتراكات حسب صلاحيات الدور

## بنية المشروع

```text
Saas model Bawab/
├── .env.example
├── .gitignore
├── README.md
├── backend/
│   ├── requirements.txt
│   ├── el_beh_el_bawab.db
│   ├── migrations/
│   │   └── 001_initial.sql
│   ├── uploads/
│   ├── tests/
│   │   ├── test_end_to_end.py
│   │   └── test_ai_assistant.py
│   └── app/
│       ├── main.py
│       ├── core/
│       ├── schemas/
│       ├── routers/
│       ├── services/
│       └── ai/
├── frontend/
│   ├── index.html
│   ├── assets/
│   └── js/
│       ├── app.js
│       ├── api.js
│       ├── ui.js
│       └── views/
└── n8n/
    └── El-Beh El-Bawab AI Assistant (Multi-Intent) v2.json
```

### مسؤوليات المجلدات

- `backend/app/main.py`: إنشاء تطبيق FastAPI، تسجيل middleware والـ routers، وإتاحة ملفات الواجهة وعمليات رفع الملفات.
- `backend/app/core`: الإعدادات، الاتصال بقاعدة البيانات، الأمان والتحقق من الهوية والصلاحيات.
- `backend/app/schemas`: نماذج Pydantic الخاصة بطلبات REST والاستجابات.
- `backend/app/routers`: مسارات المصادقة والعمارات والطلبات والمساعد والمحادثات والإشعارات والمحفظة والتقييمات والإدارة.
- `backend/app/services`: إدارة اتصالات WebSocket والإشعارات اللحظية.
- `backend/app/ai`: جسر HTTP الذي يرسل المحادثات إلى workflow الخاص بـ n8n وينظم الاستجابات.
- `backend/migrations/001_initial.sql`: مخطط SQLite الأساسي والجداول والعلاقات والقيود.
- `frontend/js/app.js`: حالة التطبيق والتوجيه وتهيئة المستخدم والاتصال اللحظي.
- `frontend/js/views`: شاشات تسجيل الدخول واللوحات وإنشاء الطلبات والتفاصيل والمحادثات والمحفظة والإدارة والملف الشخصي.

## التشغيل المحلي

### المتطلبات

- Windows
- Python 3.11 أو أحدث
- PowerShell
- اتصال شبكي اختياري لتشغيل تكامل n8n

### التثبيت وتشغيل الخادم

من جذر المشروع:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r backend/requirements.txt
Copy-Item .env.example .env
python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000 --reload
```

بعد تشغيل الخادم:

- التطبيق: `http://127.0.0.1:8000/`
- فحص الحالة: `http://127.0.0.1:8000/api/health`
- توثيق API التفاعلي: `http://127.0.0.1:8000/docs`
- مخطط OpenAPI: `http://127.0.0.1:8000/openapi.json`

لإيقاف تفعيل البيئة الافتراضية:

```powershell
deactivate
```

## إعدادات البيئة

يتم تحميل إعدادات `.env` من جذر المشروع أو داخل مجلد backend عند بدء التطبيق. لا يرفـع ملف `.env` إلى المستودع.

```dotenv
APP_NAME="البيه البواب - El-Beh El-Bawab"
APP_ENV=development
APP_PORT=8000
APP_HOST=0.0.0.0

SECRET_KEY=replace-with-a-long-random-secret
ACCESS_TOKEN_EXPIRE_SECONDS=604800

DATABASE_PATH=backend/el_beh_el_bawab.db
CORS_ORIGINS=http://localhost:8000,http://127.0.0.1:8000

N8N_ASSISTANT_WEBHOOK_URL=
N8N_ASSISTANT_API_KEY=
N8N_ASSISTANT_TIMEOUT=30
```

يجب تغيير `SECRET_KEY` في بيئات التشغيل الدائمة. قاعدة البيانات الافتراضية هي SQLite، ويجب الحفاظ على نسخ احتياطي من ملف قاعدة البيانات وملفات `backend/uploads`.

## تكامل المساعد الذكي

تكامل المساعد اختياري ولا يملك Frontend أي مفاتيح مزود ذكاء اصطناعي.

1. افتح n8n واستورد الملف:
   `n8n/El-Beh El-Bawab AI Assistant (Multi-Intent) v2.json`
2. احتفظ بمفاتيح مزود الذكاء الاصطناعي داخل n8n.
3. فعّل الـ workflow واستخدم رابط الـ Production Webhook.
4. اضبط المتغيرات الآتية في ملف `.env`:

```dotenv
N8N_ASSISTANT_WEBHOOK_URL=https://your-n8n-host/webhook/el-beh-ai-assistant
N8N_ASSISTANT_API_KEY=the-same-random-shared-secret
N8N_ASSISTANT_TIMEOUT=30
```

يرسل Backend رسالة المستخدم والتاريخ ومسودة الطلب الحالية إلى n8n ويطبع الاستجابة إلى بنية موحدة. لا يتم نشر الطلب في قاعدة البيانات إلا بعد تأكيد المستخدم الصريح من واجهة التطبيق.

عند عدم ضبط رابط الـ webhook أو عند تعذر الاتصال، يعيد المساعد رسالة حالة غير متصل ويمنع التأكيد على الطلب حتى تتوفر نتيجة صحيحة.

## حسابات التجربة

كلمة المرور الموحدة لحسابات التجربة: `Pass@123`

| الدور | رقم الهاتف | العمارة | رمز الانضمام |
| --- | --- | --- | --- |
| ساكن | `01000000002` | عمارة النيل الذهبية | `NILE-15` |
| ساكنة | `01000000003` | عمارة النيل الذهبية | `NILE-15` |
| بواب ومقدم خدمة | `01000000001` | عمارة النيل الذهبية | `NILE-15` |
| فني متعدد العمارات | `01000000011` | النيل والمعادي | `NILE-15`, `MAADI-20` |
| مدير عمارة النيل | `01000000099` | عمارة النيل الذهبية | `NILE-15` |
| مدير المنصة | `01000000000` | جميع العمارات | غير مطلوب |
| ساكن معزول في البرج الثاني | `01000000022` | برج المعادي | `MAADI-20` |

تُستخدم هذه الحسابات للاختبار المحلي، ويجب استبدالها أو تعطيلها قبل نشر النظام.

## مجموعات API الرئيسية

- `/api/auth`: التسجيل وتسجيل الدخول وتحديث كلمة المرور وبيانات المستخدم
- `/api/buildings`: بيانات العمارات والعضويات والدليل والإعلانات
- `/api/requests`: فئات الطلبات والطلبات والعروض ودورة الحالات
- `/api/ai/assistant`: جلسات المساعد الذكي ومعالجة المحادثة
- `/api/chat`: المحادثات والرسائل والاتصالات ذات الصلة بالطلب
- `/api/notifications`: الإشعارات وحالة القراءة
- `/api/wallet`: المحفظة والمعاملات والإيصالات
- `/api/reviews`: تقييمات مقدمي الخدمات
- `/api/admin`: إدارة المنصة والعمارة والبلاغات والإحصاءات

التوثيق التفصيلي للمعاملات والاستجابات متاح من واجهة Swagger عند تشغيل الخادم.

## الاختبارات

تشغيل الاختبارات من جذر المشروع مع تفعيل البيئة الافتراضية:

```powershell
python -m pytest backend/tests/test_end_to_end.py backend/tests/test_ai_assistant.py -v
```

اختبار التدفق الشامل يخلق قاعدة بيانات مؤقتة ولا يعتمد على قاعدة بيانات التطوير. يشمل الاختبارات المصادقة، عزل العمارات، العروض، دورة الطلب، المحادثات والمحفظة والإدارة.

## الملاحظات المعمارية

- العزل بين العمارات يعتمد على مطابقة `building_id` وعضويات المستخدم؛ لا يفترض التوجيه الجانبي للمستخدم الوصول لعمارة خارج عضويته.
- SQLite مناسب للتطوير والاختبارات والنشر الفردي؛ لا ينصح به كقاعدة بيانات مشتركة لمستويات التوازي والإنتاج العالي دون دراسة ترحيل معماري.
- تبقى المهاجرات محددة في `backend/migrations` وتنفذ عند بدء التشغيل بحسب سجل `schema_migrations`.
- يفضل عدم إضافة أسرار مزودي الذكاء الاصطناعي أو مفاتيح البوابات إلى Frontend أو المستودع.

---

## Voice input & confirm-by-saying (Dec 2026)

- **Confirm by chat/voice:** once the assistant says the request is ready, sending a short message with a confirm word (`أكد`, `اكد`, `تأكيد`, `انشر`, `confirm`, `publish`) publishes it directly, no button needed. Handled in `backend/app/routers/ai_assistant.py` (`is_confirm_message`), so it works regardless of the n8n workflow. It only fires when the draft is ready and not already published.
- **Speech-to-text:** the mic button records audio in the browser and posts it to `POST /api/ai/assistant/transcribe`, which calls Whisper on Groq. Set `GROQ_API_KEY` in `.env` (see `.env.example`). The transcript is sent to the assistant automatically.
- Tests: `python -m pytest backend/tests/test_confirm_and_stt.py`

# Person 3 - الصيانة والإعلانات والتقييمات

7 workflows على n8n + workflow للأخطاء + شاشتين HTML. المسارات وشكل الرد `{ ok, message, data }` زي ما اتفقنا في الـ document بالظبط.

## الـ workflows

| الملف | الـ endpoint | بيعمل إيه |
|---|---|---|
| M3-01_Report_Maintenance_AI.json | POST /bawab/maintenance/report | بلاغ صيانة، Gemini بيحدد category و priority. يقبل صورة اختيارية (`image_url` أو `image_base64`) وGemini Vision بيصنف من النص + الصورة |
| M3-02_List_Tickets.json | GET /bawab/maintenance | التذاكر، وممكن `?resident_id=` |
| M3-03_Update_Ticket_Status.json | POST /bawab/maintenance/status | تغيير حالة تذكرة (ويكتب updated_at وقت التغيير، ويبعت إشعار للساكن في تاب notifications) |
| M3-04_Maintenance_Analytics.json | GET /bawab/maintenance/analytics | تحليلات حقيقية من الشيت: إجمالي وحالات التذاكر، نسبة الحل، متوسط وقت الحل بالساعات لكل نوع، تذاكر كل أسبوع (آخر 8 أسابيع)، ترند رضا السكان من التقييمات، وأكتر الأنواع |
| M7-01_Create_Announcement.json | POST /bawab/announcements/create | إعلان جديد |
| M7-02_List_Announcements.json | GET /bawab/announcements | الإعلانات، الأحدث الأول |
| M7-03_Submit_Rating.json | POST /bawab/ratings | تقييم (target: doorman أو service، stars من 1 لـ 5) |
| M7-04_Ratings_Summary.json | GET /bawab/ratings/summary | المتوسط لكل target وآخر 5 تعليقات |
| Bawab_Error_Handler.json | - (Error Trigger) | بيلوج أي خطأ غير متوقع من الـ 7 workflows |
| M3-06_List_Notifications.json | GET /bawab/notifications | إشعارات الساكن، الأحدث الأول + عدد غير المقروء، وممكن `?resident_id=` |
| M3-05_Escalate_Old_Tickets.json | - (Schedule: كل ساعة) | بيلاقي التذاكر open اللي عدّى عليها 48 ساعة، بيعلّمها escalated في الشيت، ويبعت إشعار واحد للاتحاد في تاب notifications. idempotent: اللي اتعلّم escalated مش بيتبعت تاني |
| Bawab_Demo_Reset.json | - (Manual) | بيمسح التابات ويرجّع بيانات تجريبية جديدة (للديمو)، وبيعمل تاب notifications لو مش موجود |

الـ base: `https://YOUR-N8N-HOST/webhook`. ده placeholder، غيّره بعنوان n8n بتاعك (لو ngrok، العنوان بيتغير مع كل restart).


## التحقق من المدخلات

| المسار | المطلوب | القيم المسموحة |
|---|---|---|
| M3-01 | `resident_id`, `description` | resident_id حد أقصى 50 حرف، description من 5 لـ 500 حرف. اختياري: `image_url` (لازم http/https، حد أقصى 2000 حرف) أو `image_base64` (عادي أو data URI، حد أقصى ~5MB) مع `image_mime` (image/jpeg ولا image/png ولا image/webp ولا image/heic ولا image/heif، الافتراضي image/jpeg) |
| M3-03 | `ticket_id`, `status` | ticket_id حد أقصى 50 حرف، status: open / in_progress / done |
| M7-01 | `title`, `body` | title من 3 لـ 120 حرف، body من 3 لـ 1000 حرف |
| M7-03 | `resident_id`, `target`, `stars` | resident_id حد أقصى 50 حرف، target: doorman / service، stars: عدد صحيح من 1 لـ 5، comment حد أقصى 500 حرف |
| M3-02, M7-02, M7-04, M3-04, M3-06 | مفيش | — |

أي مدخل ناقص أو بره القيم دي بيرجع `ok: false` برسالة توضح إيه الغلط، ومفيش صف بيتكتب في الشيت.

## CI

في `.github/workflows/person3-tests.yml` GitHub Action بيشتغل بس لما حاجة تتغير جوه `person3-n8n/**` (مش هيشتغل لشغل حد تاني). بيرفع Newman ويشغّل الـ Postman collection على stub محلي (`mock-server.mjs`) بيرد بنفس شكل `{ok, message, data}` ونفس الـ validation والـ 403 — لو أي test وقع، الـ job بيفشل. ده بيغطي شكل الردود والـ auth والـ validation، ومش بيغطي n8n الحقيقي ولا Gemini ولا كتابة الشيت.

## التركيب

1. Workflows > Import from file لكل ملف JSON.
2. Credential لـ Google Sheets، واختار شيت BawabDB في كل نود Sheets (التابات: maintenance, announcements, ratings؛ وتاب notifications بيتعمل لوحده أول مرة تشغّل Bawab Demo Reset). لازم الشيت يكون متشارك معاك Editor.
3. Credential اسمه Google PaLM API بمفتاح Gemini، واختاره في نود Gemini جوه M3-01 وفي النودين الجداد "Classify With Photo (URL)" و"Classify With Photo (File)" (تلقائي بيتختار لو هو الـ credential الوحيد من نوعه).
4. المصادقة بقت جوه الـ workflows نفسها (sub-workflow اسمه Bawab Auth Verify بيتنده في أول كل endpoint)، فالـ Webhook nodes بتفضل من غير credential. بدل الـ credential، ضيف متغيرين في بيئة n8n (env vars) قبل التشغيل: `BAWAB_SERVICE_KEY` (نفس قيمة مفتاح الـ webhook السري) و`BAWAB_JWT_SECRET` (أي نص عشوائي طويل)، واعمل restart. المفاتيح بتفضل بره الملفات كلها. من غير المتغيرين دول كل الـ endpoints هترفض بـ 403.
5. عشان أكواد الدخول تتبعت على الإيميل: اعمل SMTP credential في n8n (Gmail بـ app password)، واختاره في نود "Send Code Email" جوه M3-07.
6. في كل workflow: Settings > Error workflow = "Bawab Error Handler".
7. M3-05 لازم يتفعل (Active) عشان الجدولة تشتغل كل ساعة.
8. فعّل الـ workflows (Active)، ومنهم M3-07 وM3-08 عشان تسجيل الدخول يشتغل.

## الأمان

- كل الـ endpoints بتقبل واحدة من طريقتين: مفتاح الخدمة في header اسمه `X-Bawab-Key` (للأنظمة والموديولات التانية، زي ما كان بالظبط)، أو توكن دخول في `Authorization: Bearer` (للمستخدمين). أي طلب من غير الاتنين أو بقيمة غلط بيرجع 403.
- دخول المستخدم من الشاشات: رقم الساكن، وكود مرة واحد بيتبعت على الإيميل (M3-07)، وبعدها توكن JWT صالح 24 ساعة (M3-08). المتصفح مش بيمسك المفتاح السري خالص، بس التوكن.
- في وضع المستخدم، رقم الساكن بيتاخد من التوكن نفسه مش من الطلب، فساكن ميعرفش يتصرف كساكن تاني.
- الأكواد بتتخزن هاش SHA-256 بس (مش الكود نفسه) مع صلاحية 10 دقايق وعلامة استخدام، وحد أقصى 3 أكواد في الساعة لكل ساكن، و5 محاولات غلط بيقفلوا الكود.
- المفتاح السري بيتسلم عن طريق رابط آمن (vault link) وبيلزقه مرة واحدة:
  - في n8n: كمتغير بيئة `BAWAB_SERVICE_KEY` (خطوة 4 فوق).
  - في `bawab-person3-test.html`: جوه المتغير `BAWAB_KEY` (مكانه `PASTE_YOUR_BAWAB_KEY_HERE`)، لأن صفحة الاختبار بتتكلم كخدمة مش كمستخدم.
- ملفات الـ JSON المصدّرة مفيهاش أي مفتاح حقيقي، placeholder بس.

## الاختبار

افتح `bawab-person3-test.html`، وتأكد إن BASE_URL مظبوط وإنك لزقت المفتاح في `BAWAB_KEY`، وجرب الأزرار. المفروض كل رد يرجع `"ok": true` والصفوف تظهر في الشيت.

- بلاغ بالعامية: يتصنف ويتسجل بحالة open.
- بلاغ معاه صورة: ابعت `image_url` لصورة واضحة (مثلاً تسريب) مع وصف عام، المفروض التصنيف يتأثر بالصورة (مثلاً plumbing) — ولو مفيش صورة أو Gemini وقع، السلوك زي ما هو بالظبط من غير صورة.
- لو Gemini رد بحاجة غلط، البلاغ بيتسجل `other` / `medium` وماوقعش.
- M3-03 لو الـ ticket_id مش موجود بيرجع `ok: false` ورسالة `Ticket not found`.
- طلب من غير `X-Bawab-Key` أو بمفتاح غلط: 403.
- مدخلات ناقصة أو غلط (مثلاً status مش من `open, in_progress, done` أو stars خارج 1-5): `ok: false` مع رسالة توضح إيه الغلط.
- نفس البلاغ أو التقييم مرتين ورا بعض: M3-01 بيرفض نفس الـ description لنفس الـ resident جوه ساعة، وM7-03 بيرفض نفس التقييم جوه 10 دقايق (`Duplicate ...`).
- حد أقصى 5 بلاغات (M3-01) أو 5 تقييمات (M7-03) لكل resident في الساعة: `Too many requests ...`.
- Bawab Demo Reset (Manual): بيمسح الـ 3 تابات في BawabDB ويكتب بيانات تجريبية جديدة. شغّله قبل أي ديمو لو عايز ترجّع الداتا لحالتها الأصلية. محتاج Google Drive API متفعلة في مشروع GCP.
- أي خطأ غير متوقع (مثلاً الشيت مش متاح): 500 مع `{ ok:false, message:"Something went wrong", data:null }` وبيتراجع في Bawab Error Handler.
- أي مسار أو اسم حقل يتغير لازم يتبلغ للفريق.

## الشاشات

`bawab-person3-screens.html?role=resident|union|doorman&resident_id=R001&name=يوسف`

- resident: بلاغ صيانة، تذاكري، الإعلانات، تقييم، ملخص التقييمات
- union: كل التذاكر وتغيير الحالة، إعلان جديد، الإعلانات، الملخص
- doorman: الإعلانات، الملخص

`&demo=1` بيشغلها ببيانات تجريبية من غير n8n. Person 4 يغير `BASE_URL` بس جوه الملف لما العنوان النهائي يتحدد. الدخول الحقيقي بكود مرة واحد بيوصل على إيميل الساكن، والصفحة بتحفظ التوكن وبتبعته في header اسمه `Authorization: Bearer`. مفيش أي مفتاح سري في الملف. الصفحة بتبعت كمان header اسمه `ngrok-skip-browser-warning` عشان ngrok. أرقام التجربة: R-101 لحد R-104 (ساكن) وU-100 (اتحاد ملاك).

## اللي اتجرّب فعلاً

الـ 9 workflows اتجربوا على n8n شغال ومتربطين بشيت BawabDB:

- الرد السليم لكل مسار من الـ 7، والصفوف بتتكتب وتتقري من الشيت.
- المصادقة: من غير `X-Bawab-Key` أو بمفتاح غلط بيرجع 403.
- التحقق من المدخلات: مدخلات ناقصة وقيم بره المسموح بترجع `ok: false` برسالة واضحة.
- مسار الخطأ: لما نود الشيت بيفشل، الرد بيرجع 500 مع `{"ok": false, "message": "Something went wrong", "data": null}` والخطأ بيتراجع في Bawab Error Handler.
- الشيت الفاضي: مسارات القراءة بترجع لستات فاضية `ok: true` من غير أخطاء.
- الـ dedupe والـ rate limit: التكرار بترفضه M3-01 (جوه ساعة) وM7-03 (جوه 10 دقايق)، والحد الأقصى 5 طلبات لكل resident في الساعة.
- Bawab Demo Reset: بيمسح الـ 3 تابات ويرجّع البيانات التجريبية صح.
- تصنيف Gemini في M3-01 اتجرب ببلاغ بالعامية ورجّع category و priority صح.
- الشاشتين اتفتحوا في وضع `demo=1` للأدوار التلاتة من غير أخطاء.

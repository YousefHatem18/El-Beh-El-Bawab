# Person 3 demo script — الصيانة والإعلانات والتقييمات

~7 دقايق. قبل ما تبدأ: الـ 11 workflows Active (الـ 9 + M3-07 وM3-08)، متغيري البيئة `BAWAB_SERVICE_KEY` و`BAWAB_JWT_SECRET` مضافين في n8n ومتعمله restart، الـ SMTP credential متوصل بـ M3-07، المفتاح ملزوق في `bawab-person3-test.html` وPostman، و`BASE_URL` مظبوط، وشغّلت Bawab Demo Reset عشان الداتا ترجع نضيفة. افتح الصفحة وسجّل دخولك بـ R-101: هيوصلك كود على الإيميل، اكتبه وادخل.

---

## 0) افتتاحية (30 ثانية)

**English:**
"Our building app lets residents report issues in their own words, and AI does the boring work."

- بالعربي: المشروع بيغطي 3 حاجات: الصيانة، إعلانات العمارة، وتقييم البواب والخدمة. كله شغال على n8n workflows وGoogle Sheets كقاعدة بيانات.

---

## 1) بلاغ صيانة بالعامية والـ AI بيصنفه (دقيقتين)

افتح `bawab-person3-screens.html?role=resident&resident_id=R001&name=يوسف`

- اكتب في وصف المشكلة: `النور قطع في السلم من امبارح والعمارة تقيلة`
- (اختياري، تأثير أقوى) دوس **أرفق صورة** واختار صورة العطل من الموبايل — الذكاء الاصطناعي بيبص على الصورة مع الكلام
- اضغط **ابعت البلاغ**
- بيظهر: "جاري الإرسال والتصنيف بالذكاء الاصطناعي..." وبعدها رقم التذكرة + التصنيف: كهرباء · عاجل

**English:**
"No forms, no categories to pick. He just writes in Egyptian Arabic, and Gemini classifies it and sets the priority."

- بالعربي: لاحظ إن مفيش اختيار تصنيف خالص. الـ workflow بعت الوصف لـ Gemini ورجّع category و priority، ولو الـ AI رد برد مش مفهوم البلاغ بيتسجل عادي بتصنيف "أخرى/متوسط" ومبيوقعش.
- لو أرفقت صورة: قول إن M3-01 بيقبل صورة اختيارية (رابط أو base64) وبيستخدم Gemini Vision — يعني بلاغ زي "في حاجة بايظة مش عارف إيه" مع صورة تسريب مثلاً بيتحدد plumbing/urgent من الصورة نفسها.
- ورّيهم التذكرة في **تذاكري**: بادج "عاجل" بينبض، وشريط الحالة على "اتفتحت".

---

## 2) اتحاد الملاك بيحرك التذكرة (دقيقة)

غيّر الدور لـ `role=union` من اللينك، افتح **تذاكر الصيانة**

- التذكرة الجديدة ظاهرة أول واحدة. اضغط **ابدأ التنفيذ** → توست "الحالة اتحدثت" والشريط بيمشي لـ "قيد التنفيذ"
- اضغط **تمت** → الشريط بيكمل للآخر

**English:**
"The union board sees every ticket and moves it through its lifecycle. The resident sees the progress instantly."

- بالعربي: الحالات ثلاثة بس: open / in_progress / done، وأي قيمة تانية الـ workflow بيرفضها برسالة واضحة.
- ورجّع الدور لـ `role=resident` وورّي الجرس اللي فوق: الرقم اللي عليه بيعد الإشعارات الجديدة، وتاب **الإشعارات** فيه "حالة تذكرتك بقت: قيد التنفيذ / تمت" — M3-03 بيبعت إشعار للساكن مع كل تغيير حالة.
- لو سألوا على المتابعة: في workflow شغال كل ساعة (M3-05) بيلاقي أي تذكرة open عدّى عليها 48 ساعة، بيعلّمها escalated ويبعت إشعار واحد للاتحاد فيه التذاكر المتأخرة.

---

## 2ب) التحليلات (30 ثانية)

من نفس دور الاتحاد، افتح تاب **التحليلات**

- كروت فوق: إجمالي التذاكر، المفتوحة، قيد التنفيذ، اللي اتحلّت، ونسبة الحل
- رسم بياني: تذاكر كل أسبوع، وتحته أكتر أنواع المشاكل، ومتوسط وقت الحل بالساعات لكل نوع، وترند رضا السكان

**English:**
"The union gets a live dashboard computed from the actual sheet: resolution time per category, tickets per week, and the satisfaction trend from resident ratings."

- بالعربي: كل الأرقام دي بتحسبها M3-04 من الشيت مباشرة، مفيش رقم متكتب بإيدنا. لو ضغطت تحديث بعد ما حركت تذكرة، الأرقام بتتغير.

---

## 3) إعلان من الاتحاد (دقيقة)

لسه في دور الاتحاد، افتح **إعلان جديد**

- العنوان: `صيانة الأسانسير يوم الجمعة`، النص: `الأسانسير هيتعمله صيانة من 10 لـ 12 الظهر.`
- **انشر** → "الإعلان اتنشر"
- روح تاب **الإعلانات** واضغط زرار التحديث → الإعلان ظهر فوق

**English:**
"Announcements reach every resident and the doorman the moment they're posted."

- بالعربي: لاحظ عدادات الحروف تحت العنوان والنص، دي نفس حدود الـ validation في الـ backend (3 لـ 120 و3 لـ 1000)، فمستحيل يتبعت حاجة الـ workflow هيرفضها.

---

## 4) تقييم والملخص بيتحرك (دقيقة)

ارجع لـ `role=resident`، افتح **قيّم**

- سيبها على "البواب"، اختار 5 نجوم، اكتب تعليق: `البواب محترم وسريع` → **ابعت التقييم**
- افتح **التقييمات**: متوسط البواب والخدمة، عدد التقييمات الكلي، وتعليقك ظاهر في "آخر التعليقات"

**English:**
"Ratings feed a live summary. The board finally has a number for service quality, not just complaints."

- بالعربي: المتوسطات بتحسب من الشيت على طول، والتقييم مرة واحدة بس كل 10 دقايق عشان مفيش تلاعب.

---

## 5) الأمان (دقيقة) — مهم جداً للجنة

افتح Postman، collection "Bawab Person 3"

- شغّل **NEG - no key**: امسح هيدر `X-Bawab-Key` → **403** برسالة Unauthorized (الفحص بقى جوه الـ workflow نفسه، فبيغطي المفتاح والتوكن مع بعض)
- شغّل **NEG - bad status value** → `ok:false` برسالة "status must be one of: open, in_progress, done"
- شغّل **NEG - stars out of range** → `ok:false` برسالة واضحة

**English:**
"Every endpoint is locked with a secret key. Wrong key or no key: 403. Bad input: a clear error message, never a crash."

- بالعربي: المفتاح مش في الكود ولا في GitHub، بيتخزن في n8n credentials. ولو الشيت نفسه وقع، المستخدم بيشوف 500 برسالة عامة "Something went wrong" من غير أي تفاصيل داخلية، والخطأ بيتراجع في Error Handler workflow.

---

## 6) ختام (30 ثانية)

**English:**
"Seven endpoints, one shared response contract, and everything validated, rate-limited, and logged. The other modules can plug into the same pattern."

- بالعربي: الـ 7 مسارات بيرجعوا نفس الشكل `{ok, message, data}`، فـ Person 4 يقدر يكمل بنفس النمط. وفي workflow اسمه Bawab Demo Reset بيرجّع البيانات التجريبية في ثانية لو حبينا نعيد الديمو.

---

## لو حاجة وقعت قدام اللجنة

- مفيش نت؟ افتح نفس الصفحة بـ `&demo=1` في الآخر: نفس الشاشات ببيانات تجريبية، وهيكتب فوق "وضع تجريبي".
- الـ workflow مش متفعل؟ الصفحة هتقول "اتأكد إن الـ workflow متفعل" بوضوح مش هتعلق.
- المفتاح غلط في صفحة الاختبار؟ هتظهر 403 برسالة Unauthorized. في الشاشات، توكن منتهي أو غلط بيرجعك لشاشة الدخول برسالة "الجلسة خلصت، سجل دخولك تاني".

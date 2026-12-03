# Person 3 - الصيانة والإعلانات والتقييمات

7 workflows على n8n + شاشتين HTML. المسارات وشكل الرد `{ ok, message, data }` زي ما اتفقنا في الـ document بالظبط.

## الـ workflows

| الملف | الـ endpoint | بيعمل إيه |
|---|---|---|
| M3-01_Report_Maintenance_AI.json | POST /bawab/maintenance/report | بلاغ صيانة، Gemini بيحدد category و priority |
| M3-02_List_Tickets.json | GET /bawab/maintenance | التذاكر، وممكن `?resident_id=` |
| M3-03_Update_Ticket_Status.json | POST /bawab/maintenance/status | تغيير حالة تذكرة |
| M7-01_Create_Announcement.json | POST /bawab/announcements/create | إعلان جديد |
| M7-02_List_Announcements.json | GET /bawab/announcements | الإعلانات، الأحدث الأول |
| M7-03_Submit_Rating.json | POST /bawab/ratings | تقييم (target: doorman أو service، stars من 1 لـ 5) |
| M7-04_Ratings_Summary.json | GET /bawab/ratings/summary | المتوسط لكل target وآخر 5 تعليقات |

الـ base: `https://YOUR-N8N-HOST/webhook`. ده placeholder، غيّره بعنوان n8n بتاعك (لو ngrok، العنوان بيتغير مع كل restart).

## التركيب

1. Workflows > Import from file لكل ملف JSON.
2. Credential لـ Google Sheets، واختار شيت BawabDB في كل نود Sheets (التابات: maintenance, announcements, ratings). لازم الشيت يكون متشارك معاك Editor.
3. Credential اسمه Google PaLM API بمفتاح Gemini، واختاره في نود Gemini جوه M3-01.
4. فعّل الـ workflows (Active).

## الاختبار

افتح `bawab-person3-test.html`، وتأكد إن BASE_URL مظبوط، وجرب الأزرار. المفروض كل رد يرجع `"ok": true` والصفوف تظهر في الشيت.

- بلاغ بالعامية: يتصنف ويتسجل بحالة open.
- لو Gemini رد بحاجة غلط، البلاغ بيتسجل `other` / `medium` وماوقعش.
- M3-03 لو الـ ticket_id مش موجود بيرجع `ok: false` ورسالة `Ticket not found`.
- أي مسار أو اسم حقل يتغير لازم يتبلغ للفريق.

## الشاشات

`bawab-person3-screens.html?role=resident|union|doorman&resident_id=R001&name=يوسف`

- resident: بلاغ صيانة، تذاكري، الإعلانات، تقييم، ملخص التقييمات
- union: كل التذاكر وتغيير الحالة، إعلان جديد، الإعلانات، الملخص
- doorman: الإعلانات، الملخص

`&demo=1` بيشغلها ببيانات تجريبية من غير n8n. Person 4 يغير `BASE_URL` جوه الملف لما العنوان النهائي يتحدد. الصفحة بتبعت header اسمه `ngrok-skip-browser-warning` عشان ngrok.

## اللي اتجرب فعلاً

- تصنيف Gemini في M3-01 اتجرب على n8n ببلاغ بالعامية ورجّع category و priority صح.
- منطق نودات الـ Code في الـ 7 workflows اتجرب بمدخلات تجريبية (مدخلات ناقصة، قيم غلط، ردود Gemini مش JSON).
- الشاشات اتفتحت في وضع `demo=1` للأدوار التلاتة من غير أخطاء.
- نودات Google Sheets لسه ماتجربتش على BawabDB. أول ما الشيت يتشارك لازم تتجرب الـ 7 مسارات واحد واحد.

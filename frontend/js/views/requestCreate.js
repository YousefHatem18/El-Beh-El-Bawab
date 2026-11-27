import { apiFetch, uploadFile } from "../api.js";
import { dynamicFieldLabel, esc, formatDynamicFieldValue, showConfirmDialog, showToast } from "../ui.js";

const QUICK_TEMPLATES = [
  {
    label: "تغيير أنبوبة بوتاجاز",
    category_slug: "gas_cylinder",
    urgency: "urgent",
    title: "تغيير أنبوبة البوتاجاز وفحص المنظم",
    description: "الأنبوبة خلصت ومحتاج تغييرها والتأكد من جلدة المنظم في المطبخ.",
    budget: 250,
    dyn: {
      service_mode: "شراء/تبديل أنبوبة جديدة + تركيب",
      has_existing_cylinder: "نعم، عندي أنبوبة فاضية",
      need_regulator_check: "نعم، فحص المنظم والجلدة",
    },
  },
  {
    label: "عيش سخن ولبن وبيض",
    category_slug: "groceries",
    urgency: "urgent",
    title: "طلبات فطار: عيش سخن ولبن وبيض",
    description: "١٠ أرغفة عيش بلدي سخن + ٢ لتر لبن جهينة + كرتونة بيض أحمر.",
    budget: 240,
    dyn: {
      products_list: "١٠ عيش بلدي سخن + ٢ لتر لبن جهينة + كرتونة بيض",
      preferred_brands: "جهينة",
      allow_substitutions: "استبدال بماركة مشابهة",
    },
  },
  {
    label: "أدوية من الصيدلية",
    category_slug: "pharmacy",
    urgency: "urgent",
    title: "إحضار أدوية من أقرب صيدلية",
    description: "علبة بنادول إكسترا + فيتامين سي فوار مع الفاتورة.",
    budget: 140,
    dyn: {
      medicine_names: "بنادول إكسترا + فيتامين سي فوار",
      has_prescription: "لا، أسماء أدوية واضحة",
    },
  },
  {
    label: "غسيل السيارة بالجراج",
    category_slug: "car_wash",
    urgency: "scheduled",
    title: "غسيل السيارة صباحاً في الباكية",
    description: "غسيل خارجي وتلميع الزجاج قبل الساعة ٨:٣٠ صباحاً.",
    budget: 70,
    dyn: {
      car_model_color: "كيا سيراتو فضي",
      plate_or_spot: "باكية رقم ٤",
      wash_type: "غسيل خارجي وتلميع زجاج",
    },
  },
];

export function renderRequestCreate(container, state, initialMode = "ai", navigate) {
  const { user, categories, activeBuildingId } = state;
  let mode = initialMode === "form" ? "form" : "ai";
  let selectedSlug = categories[0]?.slug || "groceries";
  let aiSessionId = null;
  let aiMessages = [
    {
      role: "assistant",
      content:
        "أهلاً بحضرتك يا فندم! أنا عم عبد السميع الذكي. احكيلي بالعامية المصرية (أو بالإنجليزي) محتاج إيه النهارده — مثلاً تغيير أنبوبة، طلبات سوبر ماركت، صيدلية، أو سباكة — وهسألك لو في حاجة ناقصة وأجهزلك الطلب عشان تراجعه وتأكده.",
    },
  ];
  let aiExtracted = null;
  let aiMissing = [];
  let aiReady = false;
  let aiLoading = false;

  function draw() {
    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 class="text-xl sm:text-2xl font-black text-burgundy-900">إنشاء طلب خدمة جديد</h1>
            <p class="text-xs text-stone-500">اختر التحدث مع المساعد الذكي أو تعبئة النموذج التفصيلي مباشرة</p>
          </div>
          <div class="flex bg-white p-1 rounded-2xl border border-cream-300 shadow-xs text-xs font-extrabold">
            <button type="button" id="mode-ai-btn" class="px-4 py-2 rounded-xl transition ${mode === "ai" ? "burgundy-grad text-white" : "text-stone-600"}">
              المساعد الذكي (AI)
            </button>
            <button type="button" id="mode-form-btn" class="px-4 py-2 rounded-xl transition ${mode === "form" ? "burgundy-grad text-white" : "text-stone-600"}">
              النموذج التقليدي
            </button>
          </div>
        </div>

        <div id="create-mode-body"></div>
      </div>
    `;

    container.querySelector("#mode-ai-btn").onclick = () => {
      mode = "ai";
      draw();
    };
    container.querySelector("#mode-form-btn").onclick = () => {
      mode = "form";
      draw();
    };

    const bodyEl = container.querySelector("#create-mode-body");
    if (mode === "ai") {
      renderAiMode(bodyEl);
    } else {
      renderFormMode(bodyEl);
    }
  }

  function renderFormMode(el) {
    const activeCat = categories.find((c) => c.slug === selectedSlug) || categories[0];
    const dynFields = activeCat?.dynamic_schema || [];

    el.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div class="lg:col-span-8 glass-card rounded-3xl p-5 sm:p-6 space-y-5">
          <!-- Quick Templates -->
          <div>
            <div class="text-xs font-extrabold text-stone-500 mb-2">قوالب سريعة:</div>
            <div class="flex flex-wrap gap-2">
              ${QUICK_TEMPLATES.map(
                (t, idx) => `
                <button type="button" data-tpl="${idx}" class="tpl-btn px-3 py-1.5 rounded-xl bg-cream-100 hover:bg-burgundy-50 border border-cream-300 text-xs font-bold text-burgundy-900 transition">
                  ${esc(t.label)}
                </button>`
              ).join("")}
            </div>
          </div>

          <form id="trad-req-form" class="space-y-4">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-bold text-stone-700 mb-1">فئة الخدمة</label>
                <select id="rf-cat" class="w-full rounded-xl border border-cream-300 px-3 py-2.5 text-sm font-bold bg-white">
                  ${categories.map((c) => `<option value="${esc(c.slug)}" ${c.slug === selectedSlug ? "selected" : ""}>${esc(c.name_ar)}</option>`).join("")}
                </select>
              </div>
              <div>
                <label class="block text-xs font-bold text-stone-700 mb-1">درجة الاستعجال</label>
                <select id="rf-urgency" class="w-full rounded-xl border border-cream-300 px-3 py-2.5 text-sm bg-white">
                  <option value="normal">عادي</option>
                  <option value="urgent">مستعجل الآن</option>
                  <option value="scheduled">مجدول بموعد</option>
                </select>
              </div>
            </div>

            <div>
              <label class="block text-xs font-bold text-stone-700 mb-1">عنوان الطلب</label>
              <input id="rf-title" type="text" required placeholder="مثال: تغيير أنبوبة البوتاجاز" class="w-full rounded-xl border border-cream-300 px-3.5 py-2.5 text-sm" />
            </div>

            <div>
              <label class="block text-xs font-bold text-stone-700 mb-1">وصف تفصيلي</label>
              <textarea id="rf-desc" rows="3" required placeholder="اشرح المطلوب بوضوح..." class="w-full rounded-xl border border-cream-300 px-3.5 py-2.5 text-sm"></textarea>
            </div>

            <!-- Dynamic Category Fields -->
            ${
              dynFields.length
                ? `<div class="bg-cream-50 border border-gold-300/70 rounded-2xl p-4 space-y-3">
                    <div class="text-xs font-black text-burgundy-900">تفاصيل خاصة بخدمة: ${esc(activeCat.name_ar)}</div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      ${dynFields
                        .map((f) => {
                          if (f.type === "select") {
                            return `
                              <div>
                                <label class="block text-xs font-bold text-stone-700 mb-1">${esc(f.label_ar)} ${f.required ? "*" : ""}</label>
                                <select data-dyn-key="${esc(f.key)}" ${f.required ? "required" : ""} class="rf-dyn w-full rounded-xl border border-cream-300 px-3 py-2 text-xs bg-white">
                                  ${(f.options || []).map((o) => `<option value="${esc(o)}">${esc(o)}</option>`).join("")}
                                </select>
                              </div>`;
                          }
                          if (f.type === "textarea") {
                            return `
                              <div class="sm:col-span-2">
                                <label class="block text-xs font-bold text-stone-700 mb-1">${esc(f.label_ar)} ${f.required ? "*" : ""}</label>
                                <textarea data-dyn-key="${esc(f.key)}" ${f.required ? "required" : ""} rows="2" placeholder="${esc(f.placeholder || "")}" class="rf-dyn w-full rounded-xl border border-cream-300 px-3 py-2 text-xs bg-white"></textarea>
                              </div>`;
                          }
                          return `
                            <div>
                              <label class="block text-xs font-bold text-stone-700 mb-1">${esc(f.label_ar)} ${f.required ? "*" : ""}</label>
                              <input type="${f.type === "number" ? "number" : "text"}" data-dyn-key="${esc(f.key)}" ${f.required ? "required" : ""} placeholder="${esc(f.placeholder || "")}" class="rf-dyn w-full rounded-xl border border-cream-300 px-3 py-2 text-xs bg-white" />
                            </div>`;
                        })
                        .join("")}
                    </div>
                  </div>`
                : ""
            }

            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label class="block text-xs font-bold text-stone-700 mb-1">الوقت المفضل</label>
                <input id="rf-time" type="text" placeholder="مثال: اليوم ٥ مساءً" class="w-full rounded-xl border border-cream-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-bold text-stone-700 mb-1">الميزانية التقديرية (اختياري)</label>
                <input id="rf-budget" type="number" min="0" value="0" class="w-full rounded-xl border border-cream-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-bold text-stone-700 mb-1">وسيلة الدفع المفضلة</label>
                <select id="rf-payment" class="w-full rounded-xl border border-cream-300 px-3 py-2 text-sm bg-white">
                  <option value="cash">كاش</option>
                  <option value="instapay">إنستا باي (InstaPay)</option>
                  <option value="wallet">المحفظة</option>
                </select>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-bold text-stone-700 mb-1">تعليمات إضافية</label>
                <input id="rf-notes" type="text" placeholder="مثال: رن الجرس مرة واحدة" class="w-full rounded-xl border border-cream-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-bold text-stone-700 mb-1">إرفاق صورة (اختياري)</label>
                <input id="rf-file" type="file" accept="image/*,.pdf" class="w-full text-xs border border-cream-300 rounded-xl p-1.5 bg-white" />
              </div>
            </div>

            <div class="flex flex-wrap gap-3 pt-2">
              <button type="submit" data-pub="true" class="flex-1 py-3 rounded-xl burgundy-grad text-white font-extrabold text-sm shadow-md hover:opacity-95 transition">
                نشر الطلب واستقبال العروض
              </button>
              <button type="button" id="save-draft-btn" class="px-5 py-3 rounded-xl bg-cream-200 hover:bg-cream-300 text-stone-800 font-bold text-sm transition">
                حفظ كمسودة
              </button>
            </div>
          </form>
        </div>

        <!-- Apartment Info Sidebar -->
        <div class="lg:col-span-4 space-y-4">
          <div class="glass-card rounded-3xl p-5 space-y-3">
            <h3 class="font-black text-sm text-burgundy-900">بيانات موقع التوصيل التلقائية</h3>
            <div class="bg-cream-50 rounded-2xl p-3.5 text-xs space-y-1.5 border border-cream-200">
              <div><strong>الساكن:</strong> ${esc(user.full_name)}</div>
              <div><strong>الشقة:</strong> ${esc(user.profile?.apartment_number || "غير محددة")}</div>
              <div><strong>الدور:</strong> ${esc(user.profile?.floor_number ?? "-")}</div>
            </div>
            <p class="text-[11px] text-stone-500">لا يظهر رقم هاتفك الشخصي في العروض العامة لحماية خصوصيتك.</p>
          </div>
          <div class="burgundy-grad text-white rounded-3xl p-5 space-y-2.5">
            <div class="font-black text-sm text-gold-300">هل تفضل الكتابة بالعامية؟</div>
            <p class="text-xs text-cream-200">استخدم المساعد الذكي ليحول كلامك الطبيعي إلى طلب منظم ويسألك عن التفاصيل الناقصة قبل النشر.</p>
            <button type="button" id="switch-to-ai-side" class="w-full py-2 rounded-xl gold-shimmer text-burgundy-900 font-extrabold text-xs">تبديل للمساعد الذكي</button>
          </div>
        </div>
      </div>
    `;

    el.querySelector("#switch-to-ai-side").onclick = () => {
      mode = "ai";
      draw();
    };
    el.querySelector("#rf-cat").onchange = (e) => {
      selectedSlug = e.target.value;
      renderFormMode(el);
    };

    el.querySelectorAll(".tpl-btn").forEach((b) => {
      b.onclick = () => {
        const t = QUICK_TEMPLATES[Number(b.dataset.tpl)];
        selectedSlug = t.category_slug;
        renderFormMode(el);
        el.querySelector("#rf-urgency").value = t.urgency;
        el.querySelector("#rf-title").value = t.title;
        el.querySelector("#rf-desc").value = t.description;
        el.querySelector("#rf-budget").value = t.budget;
        Object.entries(t.dyn || {}).forEach(([k, v]) => {
          const field = el.querySelector(`.rf-dyn[data-dyn-key="${k}"]`);
          if (field) field.value = v;
        });
        showToast("تم تطبيق القالب السريع", "يمكنك تعديل أي تفاصيل قبل النشر.", "info");
      };
    });

    async function submitTraditional(publishNow) {
      const form = el.querySelector("#trad-req-form");
      if (!form.reportValidity()) return;
      const dyn = {};
      el.querySelectorAll(".rf-dyn").forEach((inp) => {
        if (inp.value) dyn[inp.dataset.dynKey] = inp.value;
      });
      try {
        const created = await apiFetch("/requests", {
          method: "POST",
          body: JSON.stringify({
            building_id: activeBuildingId,
            category_slug: selectedSlug,
            title: el.querySelector("#rf-title").value,
            description: el.querySelector("#rf-desc").value,
            dynamic_fields: dyn,
            urgency: el.querySelector("#rf-urgency").value,
            preferred_datetime: el.querySelector("#rf-time").value || null,
            estimated_budget: Number(el.querySelector("#rf-budget").value || 0),
            instructions: el.querySelector("#rf-notes").value,
            payment_method: el.querySelector("#rf-payment").value,
            publish_immediately: publishNow,
          }),
        });
        const fileInput = el.querySelector("#rf-file");
        if (fileInput?.files?.length) {
          const fd = new FormData();
          fd.append("attachment_type", "request_photo");
          fd.append("file", fileInput.files[0]);
          await uploadFile(`/requests/${created.id}/attachments`, fd);
        }
        showToast(
          publishNow ? "تم نشر الطلب بنجاح" : "تم حفظ المسودة",
          "سيتم إخطارك فور وصول عروض مقدمي الخدمة.",
          "success"
        );
        navigate(`request:${created.id}`);
      } catch (err) {
        showToast("تعذر إنشاء الطلب", err.message, "error");
      }
    }

    el.querySelector("#trad-req-form").onsubmit = (e) => {
      e.preventDefault();
      submitTraditional(true);
    };
    el.querySelector("#save-draft-btn").onclick = () => submitTraditional(false);
  }

  function renderAiMode(el) {
    el.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <!-- Conversation Column -->
        <div class="lg:col-span-7 glass-card rounded-3xl overflow-hidden flex flex-col min-h-[560px]">
          <div class="burgundy-grad text-white p-4 flex items-center justify-between">
            <div class="flex items-center gap-3">
              <img src="/assets/logo.svg" class="w-10 h-10 rounded-xl border border-gold-400/50" alt="AI" />
              <div>
                <div class="font-black text-sm sm:text-base">عم عبد السميع الذكي (مساعد الطلبات)</div>
                <div class="text-[11px] text-gold-200">يفهم العامية المصرية والإنجليزية • لا ينشر بدون تأكيدك</div>
              </div>
            </div>
            <button id="ai-reset-btn" type="button" class="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold">محادثة جديدة</button>
          </div>

          <!-- Examples -->
          <div class="bg-cream-50 border-b border-cream-200 px-4 py-2.5 flex items-center gap-2 overflow-x-auto text-xs">
            <span class="font-bold text-stone-500 whitespace-nowrap">جرب:</span>
            <button type="button" class="ai-chip whitespace-nowrap px-3 py-1.5 rounded-xl bg-white border border-cream-300 hover:border-burgundy-500 font-semibold" data-msg="يا عم أنا محتاج حد يغيرلي أنبوبة البوتاجاز النهارده.">تغيير أنبوبة البوتاجاز</button>
            <button type="button" class="ai-chip whitespace-nowrap px-3 py-1.5 rounded-xl bg-white border border-cream-300 hover:border-burgundy-500 font-semibold" data-msg="عايز حد يجيبلي طلبات من السوبر ماركت، لبن وبيض وعيش.">طلبات سوبر ماركت</button>
            <button type="button" class="ai-chip whitespace-nowrap px-3 py-1.5 rounded-xl bg-white border border-cream-300 hover:border-burgundy-500 font-semibold" data-msg="I need someone to wash my car in parking spot 4 tomorrow morning.">English Car Wash</button>
          </div>

          <!-- Messages -->
          <div id="ai-msgs-box" class="flex-1 p-4 space-y-3 overflow-y-auto max-h-[380px] bg-cream-50/50">
            ${aiMessages
              .map((m) =>
                m.role === "user"
                  ? `<div class="flex justify-end"><div class="bg-burgundy-700 text-white rounded-2xl rounded-tr-xs px-4 py-2.5 text-xs sm:text-sm max-w-md shadow-xs whitespace-pre-line">${esc(m.content)}</div></div>`
                  : `<div class="flex justify-start"><div class="bg-white border border-cream-300 text-stone-800 rounded-2xl rounded-tl-xs px-4 py-3 text-xs sm:text-sm max-w-lg shadow-xs whitespace-pre-line leading-relaxed">${esc(m.content)}</div></div>`
              )
              .join("")}
            ${
              aiLoading
                ? `<div class="flex items-center gap-2 text-xs text-burgundy-800 font-bold p-2"><span class="w-2 h-2 rounded-full bg-burgundy-700 animate-bounce"></span><span>المساعد الذكي يحلل طلبك...</span></div>`
                : ""
            }
          </div>

          <!-- Input -->
          <form id="ai-send-form" class="p-3 bg-white border-t border-cream-200 flex items-center gap-2">
            <button id="ai-voice-btn" type="button" title="إدخال صوتي" class="px-3 py-2 rounded-xl bg-cream-100 hover:bg-cream-200 border border-cream-300 text-xs font-bold">تحدث</button>
            <input id="ai-input" type="text" required placeholder="اكتب طلبك أو أجب على سؤال المساعد..." class="flex-1 rounded-xl border border-cream-300 px-4 py-2.5 text-sm focus:border-burgundy-700 focus:outline-none" />
            <button type="submit" ${aiLoading ? "disabled" : ""} class="px-5 py-2.5 rounded-xl burgundy-grad text-white font-extrabold text-sm hover:opacity-95 disabled:opacity-50">إرسال</button>
          </form>
        </div>

        <!-- Structured Preview & Confirmation Column -->
        <div class="lg:col-span-5 space-y-4">
          <div class="glass-card rounded-3xl p-5 space-y-4">
            <div class="flex items-center justify-between border-b border-cream-200 pb-3">
              <h3 class="font-black text-sm sm:text-base text-burgundy-900">معاينة الطلب المستخرج</h3>
              <span class="text-[11px] font-bold px-2.5 py-0.5 rounded-full ${aiReady ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}">
                ${aiExtracted ? (aiReady ? "جاهز للتأكيد" : "بانتظار توضيحات") : "في انتظار رسالتك"}
              </span>
            </div>

            ${
              !aiExtracted
                ? `<div class="text-xs text-stone-500 py-8 text-center">اكتب طلبك في المحادثة وسيقوم المساعد الذكي بتحويله هنا إلى طلب منظم قابل للتعديل قبل النشر.</div>`
                : `
                ${
                  aiMissing.length
                    ? `<div class="bg-amber-50 border border-amber-300 rounded-2xl p-3 text-xs space-y-1">
                        <div class="font-extrabold text-amber-900">معلومات ناقصة (أجب عنها في الشات أو عدّلها بالأسفل):</div>
                        <ul class="list-disc pr-4 text-amber-800">${aiMissing.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
                      </div>`
                    : ""
                }
                <div class="space-y-3 text-xs">
                  <div>
                    <label class="block font-bold text-stone-700 mb-1">الفئة</label>
                    <select id="prev-cat" class="w-full rounded-xl border border-cream-300 px-3 py-2 bg-white font-bold">
                      ${categories.map((c) => `<option value="${esc(c.slug)}" ${c.slug === aiExtracted.category_slug ? "selected" : ""}>${esc(c.name_ar)}</option>`).join("")}
                    </select>
                  </div>
                  <div>
                    <label class="block font-bold text-stone-700 mb-1">عنوان الطلب</label>
                    <input id="prev-title" type="text" value="${esc(aiExtracted.title || "")}" class="w-full rounded-xl border border-cream-300 px-3 py-2 font-bold" />
                  </div>
                  <div>
                    <label class="block font-bold text-stone-700 mb-1">الوصف</label>
                    <textarea id="prev-desc" rows="3" class="w-full rounded-xl border border-cream-300 px-3 py-2">${esc(aiExtracted.description || "")}</textarea>
                  </div>
                  <div class="grid grid-cols-2 gap-2">
                    <div>
                      <label class="block font-bold text-stone-700 mb-1">الاستعجال</label>
                      <select id="prev-urg" class="w-full rounded-xl border border-cream-300 px-3 py-2 bg-white">
                        <option value="normal" ${aiExtracted.urgency === "normal" ? "selected" : ""}>عادي</option>
                        <option value="urgent" ${aiExtracted.urgency === "urgent" ? "selected" : ""}>مستعجل</option>
                        <option value="scheduled" ${aiExtracted.urgency === "scheduled" ? "selected" : ""}>بموعد</option>
                      </select>
                    </div>
                    <div>
                      <label class="block font-bold text-stone-700 mb-1">الموعد المفضل</label>
                      <input id="prev-time" type="text" value="${esc(aiExtracted.preferred_datetime || "")}" placeholder="غير محدد" class="w-full rounded-xl border border-cream-300 px-3 py-2" />
                    </div>
                  </div>
                  <div class="grid grid-cols-2 gap-2">
                    <div>
                      <label class="block font-bold text-stone-700 mb-1">ميزانية تقديرية</label>
                      <input id="prev-budget" type="number" min="0" value="${Number(aiExtracted.estimated_budget || 0)}" class="w-full rounded-xl border border-cream-300 px-3 py-2" />
                    </div>
                    <div>
                      <label class="block font-bold text-stone-700 mb-1">الدفع</label>
                      <select id="prev-pay" class="w-full rounded-xl border border-cream-300 px-3 py-2 bg-white">
                        <option value="cash" ${aiExtracted.payment_method === "cash" ? "selected" : ""}>كاش</option>
                        <option value="instapay" ${aiExtracted.payment_method === "instapay" ? "selected" : ""}>إنستا باي</option>
                        <option value="wallet" ${aiExtracted.payment_method === "wallet" ? "selected" : ""}>محفظة</option>
                      </select>
                    </div>
                  </div>
                  ${
                    Object.keys(aiExtracted.dynamic_fields || {}).length
                      ? `<div class="bg-cream-50 border border-cream-300 rounded-xl p-2.5 space-y-1">
                          <div class="font-bold text-burgundy-800">تفاصيل مستخرجة:</div>
                          ${Object.entries(aiExtracted.dynamic_fields)
                            .filter(([k, v]) => dynamicFieldLabel(categories, aiExtracted.category_slug, k) && formatDynamicFieldValue(v))
                            .map(([k, v]) => `<div><span class="text-stone-500">${esc(dynamicFieldLabel(categories, aiExtracted.category_slug, k))}:</span> <strong>${esc(formatDynamicFieldValue(v))}</strong></div>`)
                            .join("")}
                        </div>`
                      : ""
                  }
                  <button id="ai-publish-btn" type="button" class="w-full py-3 rounded-xl burgundy-grad text-white font-black text-sm shadow-md hover:opacity-95 transition">
                    تأكيد ونشر الطلب لمقدمي الخدمة
                  </button>
                </div>
              `
            }
          </div>
        </div>
      </div>
    `;

    const msgsBox = el.querySelector("#ai-msgs-box");
    if (msgsBox) msgsBox.scrollTop = msgsBox.scrollHeight;

    async function sendMsg(text) {
      if (!text.trim() || aiLoading) return;
      aiMessages.push({ role: "user", content: text.trim() });
      aiLoading = true;
      renderAiMode(el);
      try {
        const res = await apiFetch("/ai/assistant/message", {
          method: "POST",
          body: JSON.stringify({
            session_id: aiSessionId,
            building_id: activeBuildingId,
            message: text.trim(),
            language: "auto",
          }),
        });
        aiSessionId = res.session_id;
        aiMessages = res.messages;
        aiExtracted = res.extracted_request;
        aiMissing = res.missing_fields || [];
        aiReady = res.ready_for_confirmation;
      } catch (err) {
        aiMessages.push({ role: "assistant", content: `عذراً حدث خطأ: ${err.message}` });
      } finally {
        aiLoading = false;
        renderAiMode(el);
      }
    }

    el.querySelector("#ai-send-form").onsubmit = (e) => {
      e.preventDefault();
      const inp = el.querySelector("#ai-input");
      const val = inp.value;
      inp.value = "";
      sendMsg(val);
    };
    el.querySelectorAll(".ai-chip").forEach((c) => {
      c.onclick = () => sendMsg(c.dataset.msg);
    });
    el.querySelector("#ai-reset-btn").onclick = () => {
      aiSessionId = null;
      aiExtracted = null;
      aiMissing = [];
      aiReady = false;
      aiMessages = [aiMessages[0]];
      renderAiMode(el);
    };

    // Voice input via Web Speech API if available
    el.querySelector("#ai-voice-btn").onclick = () => {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) {
        showToast("الإدخال الصوتي غير مدعوم في هذا المتصفح", "يمكنك الكتابة مباشرة بالعامية المصرية.", "warning");
        return;
      }
      const rec = new SR();
      rec.lang = "ar-EG";
      rec.interimResults = false;
      rec.onresult = (evt) => {
        const transcript = evt.results?.[0]?.[0]?.transcript;
        if (transcript) {
          el.querySelector("#ai-input").value = transcript;
          showToast("تم التقاط الصوت", transcript, "info");
        }
      };
      rec.onerror = () => showToast("تعذر التقاط الصوت", "تأكد من صلاحية الميكروفون", "error");
      rec.start();
    };

    const pubBtn = el.querySelector("#ai-publish-btn");
    if (pubBtn) {
      pubBtn.onclick = async () => {
        const ok = await showConfirmDialog({
          title: "تأكيد نشر الطلب",
          message: "هل راجعت كل تفاصيل الطلب وتريد نشره الآن لاستقبال عروض مقدمي الخدمة؟",
          confirmLabel: "نعم، انشر الطلب",
        });
        if (!ok) return;
        try {
          const created = await apiFetch("/ai/assistant/publish", {
            method: "POST",
            body: JSON.stringify({
              session_id: aiSessionId,
              building_id: activeBuildingId,
              confirmed: true,
              category_slug: el.querySelector("#prev-cat").value,
              title: el.querySelector("#prev-title").value,
              description: el.querySelector("#prev-desc").value,
              dynamic_fields: aiExtracted.dynamic_fields || {},
              urgency: el.querySelector("#prev-urg").value,
              preferred_datetime: el.querySelector("#prev-time").value || null,
              estimated_budget: Number(el.querySelector("#prev-budget").value || 0),
              instructions: aiExtracted.instructions || "",
              payment_method: el.querySelector("#prev-pay").value,
            }),
          });
          showToast("تم نشر الطلب بنجاح", "سيصلك إشعار عند وصول العروض.", "success");
          navigate(`request:${created.id}`);
        } catch (err) {
          showToast("تعذر نشر الطلب", err.message, "error");
        }
      };
    }
  }

  draw();
}

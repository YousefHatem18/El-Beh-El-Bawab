import { apiFetch, uploadFile } from "../api.js";
import { dynamicFieldLabel, esc, formatDynamicFieldValue, showToast } from "../ui.js";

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
      content: "أهلاً! قولي محتاج إيه (اكتب أو اضغط المايك). ولما الطلب يجهز قول «أكد» وأنا أنشره.",
    },
  ];
  let aiExtracted = null;
  let aiMissing = [];
  let aiReady = false;
  let aiLoading = false;
  let recorder = null;
  let recStream = null;
  let recording = false;
  let transcribing = false;

  function draw() {
    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex items-center justify-between gap-3">
          <h1 class="text-xl sm:text-2xl font-black text-stone-900">طلب جديد</h1>
          <div class="flex bg-white p-1 rounded-xl border border-cream-300 text-xs font-bold">
            <button type="button" id="mode-ai-btn" class="px-4 py-2 rounded-lg ${mode === "ai" ? "burgundy-grad text-white" : "text-stone-600"}">المساعد</button>
            <button type="button" id="mode-form-btn" class="px-4 py-2 rounded-lg ${mode === "form" ? "burgundy-grad text-white" : "text-stone-600"}">نموذج</button>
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

        <div class="lg:col-span-4">
          <div class="glass-card rounded-2xl p-5 space-y-2 text-sm">
            <h3 class="font-black text-stone-900">عنوان التوصيل</h3>
            <div>${esc(user.full_name)}</div>
            <div class="text-stone-600">${esc(user.profile?.apartment_number || "شقة غير محددة")} • الدور ${esc(user.profile?.floor_number ?? "-")}</div>
          </div>
        </div>
      </div>
    `;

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

  function stopStream() {
    if (recStream) recStream.getTracks().forEach((t) => t.stop());
    recStream = null;
  }

  async function startRecording(el, sendMsg) {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      showToast("المتصفح مش بيدعم التسجيل الصوتي", "اكتب طلبك بدلاً من ذلك.", "warning");
      return;
    }
    try {
      recStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      showToast("مفيش صلاحية للمايك", "اسمح للمتصفح باستخدام الميكروفون.", "error");
      return;
    }
    const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((m) => MediaRecorder.isTypeSupported(m));
    const chunks = [];
    recorder = new MediaRecorder(recStream, mime ? { mimeType: mime } : undefined);
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = async () => {
      stopStream();
      recording = false;
      const type = recorder.mimeType || "audio/webm";
      const blob = new Blob(chunks, { type });
      if (blob.size < 1500) {
        renderAiMode(el);
        showToast("التسجيل قصير جداً", "اضغط المايك وتكلم ثانيتين على الأقل.", "warning");
        return;
      }
      transcribing = true;
      renderAiMode(el);
      try {
        const fd = new FormData();
        fd.append("audio", blob, `voice.${type.includes("mp4") ? "m4a" : "webm"}`);
        const out = await uploadFile("/ai/assistant/transcribe?language=ar", fd);
        transcribing = false;
        await sendMsg(out.text);
      } catch (err) {
        transcribing = false;
        renderAiMode(el);
        showToast("تعذر تحويل الصوت", err.message, "error");
      }
    };
    recorder.start();
    recording = true;
    renderAiMode(el);
  }

  function renderAiMode(el) {
    const showPreview = !!aiExtracted;
    el.innerHTML = `
      <div class="grid grid-cols-1 ${showPreview ? "lg:grid-cols-12" : ""} gap-5 max-w-5xl mx-auto">
        <div class="${showPreview ? "lg:col-span-7" : ""} glass-card rounded-2xl overflow-hidden flex flex-col min-h-[520px]">
          <div class="px-4 py-3 border-b border-cream-200 flex items-center justify-between">
            <div class="font-black text-sm text-stone-900">عم عبد السميع</div>
            <button id="ai-reset-btn" type="button" class="text-xs font-bold text-stone-500 hover:text-burgundy-700">محادثة جديدة</button>
          </div>

          <div id="ai-msgs-box" class="flex-1 p-4 space-y-3 overflow-y-auto max-h-[420px] bg-cream-50">
            ${aiMessages
              .map((m) =>
                m.role === "user"
                  ? `<div class="flex justify-end"><div class="bg-burgundy-700 text-white rounded-2xl px-4 py-2.5 text-sm max-w-md whitespace-pre-line">${esc(m.content)}</div></div>`
                  : `<div class="flex justify-start"><div class="bg-white border border-cream-200 text-stone-800 rounded-2xl px-4 py-2.5 text-sm max-w-md whitespace-pre-line leading-relaxed">${esc(m.content)}</div></div>`
              )
              .join("")}
            ${
              aiLoading || transcribing
                ? `<div class="text-xs text-stone-500 p-2">${transcribing ? "بحوّل الصوت لكلام..." : "بفكر..."}</div>`
                : ""
            }
          </div>

          <form id="ai-send-form" class="p-3 bg-white border-t border-cream-200 flex items-center gap-2">
            <button id="ai-voice-btn" type="button" ${aiLoading || transcribing ? "disabled" : ""} title="${recording ? "إيقاف وإرسال" : "تحدث"}" class="w-11 h-11 shrink-0 rounded-full border border-cream-300 bg-cream-100 hover:bg-cream-200 flex items-center justify-center disabled:opacity-50 ${recording ? "mic-rec" : ""}">
              <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>
            </button>
            <input id="ai-input" type="text" required ${recording ? "disabled" : ""} placeholder="${recording ? "بسمعك... اضغط المايك تاني للإرسال" : "اكتب طلبك..."}" class="flex-1 rounded-xl border border-cream-300 px-4 py-2.5 text-sm focus:border-burgundy-700 focus:outline-none" />
            <button type="submit" ${aiLoading || recording || transcribing ? "disabled" : ""} class="px-5 py-2.5 rounded-xl burgundy-grad text-white font-bold text-sm disabled:opacity-50">إرسال</button>
          </form>
        </div>

        ${
          !showPreview
            ? ""
            : `
        <div class="lg:col-span-5 glass-card rounded-2xl p-5 space-y-3 h-fit">
          <div class="flex items-center justify-between border-b border-cream-200 pb-3">
            <h3 class="font-black text-sm text-stone-900">الطلب</h3>
            <span class="text-[11px] font-bold px-2.5 py-0.5 rounded-full ${aiReady ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}">${aiReady ? "جاهز — قول «أكد»" : "ناقص بيانات"}</span>
          </div>
          ${
            aiMissing.length
              ? `<div class="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900"><ul class="list-disc pr-4">${aiMissing.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>`
              : ""
          }
          <div class="space-y-3 text-xs">
            <div>
              <label class="block font-bold text-stone-700 mb-1">الفئة</label>
              <select id="prev-cat" class="w-full rounded-xl border border-cream-300 px-3 py-2 bg-white">
                ${categories.map((c) => `<option value="${esc(c.slug)}" ${c.slug === aiExtracted.category_slug ? "selected" : ""}>${esc(c.name_ar)}</option>`).join("")}
              </select>
            </div>
            <div>
              <label class="block font-bold text-stone-700 mb-1">العنوان</label>
              <input id="prev-title" type="text" value="${esc(aiExtracted.title || "")}" class="w-full rounded-xl border border-cream-300 px-3 py-2" />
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
                <label class="block font-bold text-stone-700 mb-1">الموعد</label>
                <input id="prev-time" type="text" value="${esc(aiExtracted.preferred_datetime || "")}" placeholder="غير محدد" class="w-full rounded-xl border border-cream-300 px-3 py-2" />
              </div>
              <div>
                <label class="block font-bold text-stone-700 mb-1">الميزانية</label>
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
                ? `<div class="bg-cream-50 border border-cream-200 rounded-xl p-2.5 space-y-1">
                    ${Object.entries(aiExtracted.dynamic_fields)
                      .filter(([k, v]) => dynamicFieldLabel(categories, aiExtracted.category_slug, k) && formatDynamicFieldValue(v))
                      .map(([k, v]) => `<div><span class="text-stone-500">${esc(dynamicFieldLabel(categories, aiExtracted.category_slug, k))}:</span> <strong>${esc(formatDynamicFieldValue(v))}</strong></div>`)
                      .join("")}
                  </div>`
                : ""
            }
            <button id="ai-publish-btn" type="button" ${aiReady ? "" : "disabled"} class="w-full py-2.5 rounded-xl burgundy-grad text-white font-bold text-sm disabled:opacity-40">نشر الطلب</button>
          </div>
        </div>`
        }
      </div>
    `;

    const msgsBox = el.querySelector("#ai-msgs-box");
    if (msgsBox) msgsBox.scrollTop = msgsBox.scrollHeight;

    async function sendMsg(text) {
      if (!text || !text.trim() || aiLoading) return;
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
        if (res.published && res.request) {
          showToast("تم نشر الطلب", "هتوصلك العروض قريباً.", "success");
          navigate(`request:${res.request.id}`);
          return;
        }
      } catch (err) {
        aiMessages.push({ role: "assistant", content: `حصل خطأ: ${err.message}` });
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
    el.querySelector("#ai-reset-btn").onclick = () => {
      aiSessionId = null;
      aiExtracted = null;
      aiMissing = [];
      aiReady = false;
      aiMessages = [aiMessages[0]];
      renderAiMode(el);
    };

    el.querySelector("#ai-voice-btn").onclick = () => {
      if (recording && recorder) {
        recorder.stop();
      } else {
        startRecording(el, sendMsg);
      }
    };

    const pubBtn = el.querySelector("#ai-publish-btn");
    if (pubBtn) {
      pubBtn.onclick = async () => {
        pubBtn.disabled = true;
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
          showToast("تم نشر الطلب", "هتوصلك العروض قريباً.", "success");
          navigate(`request:${created.id}`);
        } catch (err) {
          pubBtn.disabled = false;
          showToast("تعذر نشر الطلب", err.message, "error");
        }
      };
    }
  }

  draw();
}

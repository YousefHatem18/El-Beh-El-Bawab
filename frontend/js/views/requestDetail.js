import { apiFetch, uploadFile } from "../api.js";
import {
  PAYMENT_LABELS,
  dynamicFieldLabel,
  emptyState,
  esc,
  formatDynamicFieldValue,
  formatCurrency,
  formatDateTime,
  iconSvg,
  showConfirmDialog,
  showToast,
  skeletonCards,
  statusBadge,
  urgencyBadge,
} from "../ui.js";

export async function renderRequestDetail(container, state, requestId, navigate) {
  const { user, categories = [] } = state;
  container.innerHTML = `<div class="space-y-4">${skeletonCards(3)}</div>`;

  async function load() {
    try {
      const req = await apiFetch(`/requests/${requestId}`);
      const isResident = req.resident_id === user.id;
      const isAssignedProvider = req.assigned_provider_id === user.id;
      const isAdmin = ["building_admin", "super_admin"].includes(user.role);
      const visibleDynamicFields = Object.entries(req.dynamic_fields || {}).filter(
        ([key, value]) => dynamicFieldLabel(categories, req.category_slug, key) && formatDynamicFieldValue(value)
      );

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex items-center justify-between gap-3">
            <button id="back-dash-btn" class="text-xs sm:text-sm font-extrabold text-burgundy-800 hover:underline">← العودة للوحة التحكم</button>
            <div class="flex items-center gap-2">
              ${statusBadge(req.status)}
              ${urgencyBadge(req.urgency)}
            </div>
          </div>

          <!-- Header Card -->
          <div class="glass-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div class="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
              <div class="flex items-start gap-3">
                <span class="w-10 h-10 rounded-xl bg-burgundy-50 text-burgundy-700 flex items-center justify-center">${iconSvg("service", "w-5 h-5")}</span>
                <div>
                  <h1 class="text-xl sm:text-2xl font-black text-burgundy-900">${esc(req.title)}</h1>
                  <div class="text-xs text-stone-500 mt-1">
                    ${esc(req.building_name)} • ${esc(req.apartment_number)} • الساكن: <strong>${esc(req.resident_name)}</strong> • ${formatDateTime(req.created_at)}
                  </div>
                </div>
              </div>
              <div class="flex flex-wrap gap-2">
                ${
                  (isResident || isAdmin) && ["draft", "published", "offers_received", "offer_accepted", "provider_assigned"].includes(req.status)
                    ? `<button id="cancel-req-btn" class="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-extrabold">إلغاء الطلب</button>`
                    : ""
                }
                ${
                  (isResident || isAssignedProvider) && !["draft", "cancelled", "disputed"].includes(req.status)
                    ? `<button id="dispute-req-btn" class="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 text-xs font-extrabold">الإبلاغ عن مشكلة / نزاع</button>`
                    : ""
                }
              </div>
            </div>

            <p class="text-sm text-stone-800 bg-cream-50 p-4 rounded-2xl border border-cream-200 leading-relaxed">${esc(req.description)}</p>

            ${
              visibleDynamicFields.length
                ? `<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    ${visibleDynamicFields
                      .map(
                        ([k, v]) => `
                      <div class="bg-white border border-cream-300 rounded-xl p-2.5 text-xs">
                        <div class="text-stone-400 font-bold">${esc(dynamicFieldLabel(categories, req.category_slug, k))}</div>
                        <div class="font-extrabold text-stone-800 mt-0.5">${esc(formatDynamicFieldValue(v))}</div>
                      </div>`
                      )
                      .join("")}
                  </div>`
                : ""
            }

            <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-cream-200 text-xs">
              <div><span class="text-stone-400 block">الموعد المفضل</span><strong>${esc(req.preferred_datetime || "في أقرب وقت")}</strong></div>
              <div><span class="text-stone-400 block">الميزانية التقديرية</span><strong>${req.estimated_budget > 0 ? formatCurrency(req.estimated_budget) : "مفتوحة للعروض"}</strong></div>
              <div><span class="text-stone-400 block">الدفع المفضل</span><strong>${PAYMENT_LABELS[req.payment_method] || req.payment_method}</strong></div>
              <div><span class="text-stone-400 block">مقدم الخدمة المعين</span><strong>${esc(req.assigned_provider_name || "لم يُعيّن بعد")}</strong></div>
            </div>

            ${
              req.instructions
                ? `<div class="text-xs bg-gold-100/50 border border-gold-300 rounded-xl p-3"><strong>تعليمات:</strong> ${esc(req.instructions)}</div>`
                : ""
            }

            ${
              req.attachments?.length
                ? `<div class="flex flex-wrap gap-2 pt-2">
                    ${req.attachments
                      .map(
                        (a) => `<a href="${esc(a.file_url)}" target="_blank" class="px-3 py-1.5 rounded-xl bg-cream-100 border border-cream-300 text-xs font-bold text-burgundy-800 hover:underline">${esc(a.file_name)}</a>`
                      )
                      .join("")}
                  </div>`
                : ""
            }
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <!-- Left: Offers, Lifecycle Actions, Billing & Review -->
            <div class="lg:col-span-8 space-y-6">
              <!-- Provider Lifecycle Controls -->
              ${
                isAssignedProvider && ["provider_assigned", "provider_on_the_way", "in_progress"].includes(req.status)
                  ? `<div class="glass-card rounded-3xl p-5 border-burgundy-300 space-y-3">
                      <h3 class="font-black text-base text-burgundy-900">تحديث مرحلة التنفيذ</h3>
                      <div class="flex flex-wrap gap-2">
                        ${req.status === "provider_assigned" ? `<button data-next="provider_on_the_way" class="life-btn px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-extrabold">أنا في الطريق للساكن</button>` : ""}
                        ${["provider_assigned", "provider_on_the_way"].includes(req.status) ? `<button data-next="in_progress" class="life-btn px-4 py-2.5 rounded-xl bg-purple-700 text-white text-xs font-extrabold">بدأت التنفيذ الآن</button>` : ""}
                        <button data-next="completed_by_provider" class="life-btn px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-extrabold">أنهيت الخدمة (بانتظار تأكيد الساكن)</button>
                      </div>
                    </div>`
                  : ""
              }

              <!-- Resident Confirm Completion -->
              ${
                isResident && req.status === "completed_by_provider"
                  ? `<div class="bg-emerald-50 border-2 border-emerald-400 rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div>
                        <div class="font-black text-emerald-900">أفاد مقدم الخدمة بإتمام العمل</div>
                        <p class="text-xs text-emerald-800 mt-0.5">بعد مراجعة الخدمة والفاتورة، اضغط تأكيد إتمام الخدمة لإغلاق الطلب وتقييم مقدم الخدمة.</p>
                      </div>
                      <button id="confirm-complete-btn" class="px-5 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-black text-xs shrink-0">تأكيد إتمام الخدمة</button>
                    </div>`
                  : ""
              }

              <!-- Billing & Payment Verification Card -->
              ${renderBillingCard(req, isResident, isAssignedProvider, isAdmin)}

              <!-- Review Card (Only when confirmed_by_resident) -->
              ${renderReviewCard(req, isResident)}

              <!-- Offers Section -->
              <div class="glass-card rounded-3xl p-5 space-y-4">
                <div class="flex items-center justify-between">
                  <h3 class="font-black text-base text-burgundy-900">عروض مقدمي الخدمة (${req.offers?.length || 0})</h3>
                  ${
                    user.role === "provider" && ["published", "offers_received"].includes(req.status) && !req.offers?.some((o) => o.status === "pending")
                      ? `<button id="detail-add-offer-btn" class="px-4 py-2 rounded-xl burgundy-grad text-white text-xs font-extrabold">+ تقديم عرض سعر</button>`
                      : ""
                  }
                </div>
                <div id="offers-list" class="space-y-3">
                  ${
                    req.offers?.length
                      ? req.offers.map((o) => renderOfferCard(o, req, isResident)).join("")
                      : emptyState("", "لا توجد عروض أسعار بعد", "سيتم إخطارك فور قيام البواب أو مقدمي الخدمة بتقديم عروضهم.")
                  }
                </div>
              </div>
            </div>

            <!-- Right: Status Timeline & Chat Trigger -->
            <div class="lg:col-span-4 space-y-5">
              ${
                req.assigned_provider_id && (isResident || isAssignedProvider)
                  ? `<div class="burgundy-grad text-white rounded-3xl p-5 space-y-3">
                      <div class="font-black text-sm text-gold-300">المحادثة والتفاوض المباشر</div>
                      <p class="text-xs text-cream-200">تواصل بأمان داخل التطبيق دون كشف رقم الهاتف الشخصي.</p>
                      <button id="open-req-chat-btn" class="w-full py-2.5 rounded-xl gold-shimmer text-burgundy-900 font-black text-xs">فتح المحادثة الآن</button>
                    </div>`
                  : ""
              }

              <div class="glass-card rounded-3xl p-5 space-y-3">
                <h3 class="font-black text-sm text-burgundy-900">سجل مراحل الطلب</h3>
                <div class="space-y-3 border-r-2 border-gold-400 pr-3">
                  ${(req.status_history || [])
                    .map(
                      (h) => `
                    <div class="text-xs">
                      <div class="font-extrabold text-burgundy-900">${statusBadge(h.new_status)}</div>
                      ${h.note ? `<div class="text-stone-600 mt-1">${esc(h.note)}</div>` : ""}
                      <div class="text-[10px] text-stone-400 mt-0.5">${esc(h.changed_by_name || "النظام")} • ${formatDateTime(h.created_at)}</div>
                    </div>`
                    )
                    .join("")}
                </div>
              </div>
            </div>
          </div>
        </div>
      `;

      bindHandlers(req, isResident, isAssignedProvider, isAdmin);
    } catch (err) {
      container.innerHTML = emptyState("", "تعذر تحميل تفاصيل الطلب", err.message);
    }
  }

  function renderOfferCard(o, req, isResident) {
    const statusLabels = {
      pending: "قيد المراجعة",
      accepted: "مقبول",
      rejected: "مرفوض",
      counter_requested: "تم طلب تفاوض",
      withdrawn: "مسحوب",
    };
    return `
      <div class="rounded-2xl border ${o.status === "accepted" ? "border-emerald-400 bg-emerald-50/40" : "border-cream-300 bg-cream-50/60"} p-4 space-y-3 text-xs">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div class="flex items-center gap-2">
              <strong class="text-sm text-burgundy-900">${esc(o.provider_name)}</strong>
              ${o.provider_verified ? `<span class="text-[10px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full font-bold">✓ موثق</span>` : ""}
              <span class="text-gold-700 font-bold"><span class="text-gold-600">★</span> ${Number(o.provider_rating || 5).toFixed(1)} (${o.provider_jobs || 0} عمل)</span>
            </div>
            <div class="text-stone-500 mt-0.5">الوصول خلال ${o.estimated_arrival_minutes} دقيقة • ${esc(o.availability_note || "")}</div>
          </div>
          <span class="px-2.5 py-1 rounded-full font-bold bg-white border border-cream-300">${statusLabels[o.status] || o.status}</span>
        </div>

        <div class="grid grid-cols-3 gap-2 bg-white p-2.5 rounded-xl border border-cream-200 text-center">
          <div><span class="text-stone-400 block">أجرة الخدمة</span><strong>${formatCurrency(o.service_fee)}</strong></div>
          <div><span class="text-stone-400 block">تقدير المشتريات</span><strong>${formatCurrency(o.estimated_items_cost)}</strong></div>
          <div><span class="text-stone-400 block">الإجمالي التقديري</span><strong class="text-burgundy-800">${formatCurrency(o.total_estimated_cost)}</strong></div>
        </div>

        ${o.notes ? `<p class="text-stone-700">${esc(o.notes)}</p>` : ""}
        ${o.counter_offer_price != null ? `<div class="bg-amber-50 border border-amber-300 rounded-xl p-2 font-bold text-amber-900">عرض التفاوض من الساكن: أجرة خدمة ${formatCurrency(o.counter_offer_price)} ${o.counter_note ? `— ${esc(o.counter_note)}` : ""}</div>` : ""}

        ${
          isResident && ["published", "offers_received"].includes(req.status) && ["pending", "counter_requested"].includes(o.status)
            ? `<div class="flex flex-wrap gap-2 pt-1">
                <button data-act="accept" data-oid="${o.id}" class="offer-act-btn px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold">قبول العرض</button>
                <button data-act="counter" data-oid="${o.id}" class="offer-act-btn px-3.5 py-2 rounded-xl bg-gold-200 hover:bg-gold-400 text-burgundy-900 font-bold">تفاوض على السعر</button>
                <button data-act="reject" data-oid="${o.id}" class="offer-act-btn px-3.5 py-2 rounded-xl bg-rose-100 text-rose-800 font-bold">رفض</button>
                <button data-chat-prov="${o.provider_id}" class="chat-offer-btn px-3.5 py-2 rounded-xl bg-white border border-cream-300 font-bold text-burgundy-800">محادثة</button>
              </div>`
            : ""
        }
      </div>
    `;
  }

  function renderBillingCard(req, isResident, isAssignedProvider, isAdmin) {
    if (!req.assigned_provider_id) return "";
    const p = req.payment;
    return `
      <div class="glass-card rounded-3xl p-5 space-y-4">
        <div class="flex items-center justify-between">
          <h3 class="font-black text-base text-burgundy-900">الفاتورة النهائية والتحصيل</h3>
          <span class="text-xs font-extrabold px-2.5 py-1 rounded-full ${p?.status === "verified_paid" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}">
            ${p ? esc(p.status) : "بانتظار الفاتورة"}
          </span>
        </div>

        ${
          p
            ? `<div class="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-cream-50 p-3 rounded-2xl border border-cream-200 text-xs text-center">
                <div><span class="text-stone-500 block">المشتريات الفعلية</span><strong>${formatCurrency(p.items_cost)}</strong></div>
                <div><span class="text-stone-500 block">أجرة الخدمة</span><strong>${formatCurrency(p.service_fee)}</strong></div>
                <div><span class="text-stone-500 block">الإكرامية</span><strong>${formatCurrency(p.tip_amount)}</strong></div>
                <div><span class="text-stone-500 block">الإجمالي</span><strong class="text-burgundy-900 text-sm">${formatCurrency(p.total_amount)}</strong></div>
              </div>`
            : ""
        }

        ${
          isAssignedProvider && (!p || p.status !== "verified_paid")
            ? `<form id="submit-bill-form" class="bg-cream-50 border border-cream-300 rounded-2xl p-4 space-y-3 text-xs">
                <div class="font-extrabold text-burgundy-900">تسجيل/تحديث الفاتورة الفعلية وإيصال المشتريات:</div>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label class="block font-bold mb-1">تكلفة المشتريات الفعلية</label>
                    <input id="bill-items" type="number" min="0" step="0.5" value="${Number(p?.items_cost || 0)}" class="w-full rounded-xl border border-cream-300 px-3 py-2 bg-white" />
                  </div>
                  <div>
                    <label class="block font-bold mb-1">أجرة الخدمة</label>
                    <input id="bill-fee" type="number" min="0" step="0.5" value="${Number(p?.service_fee || 0)}" class="w-full rounded-xl border border-cream-300 px-3 py-2 bg-white" />
                  </div>
                  <div>
                    <label class="block font-bold mb-1">صورة الإيصال (اختياري)</label>
                    <input id="bill-receipt" type="file" accept="image/*,.pdf" class="w-full rounded-xl border border-cream-300 p-1 bg-white" />
                  </div>
                </div>
                <button type="submit" class="px-4 py-2 rounded-xl burgundy-grad text-white font-extrabold">إرسال الفاتورة للساكن</button>
              </form>`
            : ""
        }

        ${
          isResident && p && p.provider_submitted_bill && p.status === "awaiting_resident_confirm"
            ? `<form id="confirm-bill-form" class="bg-gold-100/40 border border-gold-400 rounded-2xl p-4 space-y-3 text-xs">
                <div class="font-extrabold text-burgundy-900">مراجعة الفاتورة وتحديد وسيلة الدفع:</div>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label class="block font-bold mb-1">وسيلة الدفع</label>
                    <select id="pay-method" class="w-full rounded-xl border border-cream-300 px-3 py-2 bg-white">
                      <option value="cash">كاش</option>
                      <option value="instapay">إنستا باي (InstaPay)</option>
                      <option value="wallet">المحفظة</option>
                    </select>
                  </div>
                  <div>
                    <label class="block font-bold mb-1">إكرامية إضافية (ج.م)</label>
                    <input id="pay-tip" type="number" min="0" value="${Number(p.tip_amount || 0)}" class="w-full rounded-xl border border-cream-300 px-3 py-2 bg-white" />
                  </div>
                  <div>
                    <label class="block font-bold mb-1">مرجع InstaPay (إن وجد)</label>
                    <input id="pay-ref" type="text" placeholder="INSTA-123456" class="w-full rounded-xl border border-cream-300 px-3 py-2 bg-white" />
                  </div>
                </div>
                <button type="submit" class="px-4 py-2.5 rounded-xl bg-emerald-700 text-white font-extrabold">موافقة على الفاتورة والدفع</button>
              </form>`
            : ""
        }

        ${
          (isAssignedProvider || isAdmin) && p && p.status === "awaiting_verification"
            ? `<div class="bg-sky-50 border border-sky-300 rounded-2xl p-4 flex items-center justify-between gap-3 text-xs">
                <div>
                  <div class="font-extrabold text-sky-900">أكد الساكن الدفع (${PAYMENT_LABELS[p.payment_method] || p.payment_method}) ${p.instapay_reference ? `— مرجع: ${esc(p.instapay_reference)}` : ""}</div>
                  <div class="text-sky-700">يرجى التحقق من الاستلام الفعلي لاعتماد المعاملة المالية.</div>
                </div>
                <button id="verify-pay-btn" data-pid="${p.id}" class="px-4 py-2 rounded-xl bg-emerald-700 text-white font-extrabold shrink-0">تأكيد استلام المبلغ ✓</button>
              </div>`
            : ""
        }
      </div>
    `;
  }

  function renderReviewCard(req, isResident) {
    if (req.status !== "confirmed_by_resident") return "";
    if (req.review) {
      return `
        <div class="glass-card rounded-3xl p-5 space-y-2">
          <h3 class="font-black text-sm text-burgundy-900">تقييمك لهذه الخدمة</h3>
          <div class="text-gold-600 font-bold">${"★".repeat(req.review.rating)} (${req.review.rating}/5)</div>
          <p class="text-xs text-stone-700">${esc(req.review.comment || "بدون تعليق")}</p>
        </div>
      `;
    }
    if (!isResident) return "";
    return `
      <div class="glass-card rounded-3xl p-5 space-y-3">
        <h3 class="font-black text-base text-burgundy-900">قيّم الخدمة ومقدم الخدمة</h3>
        <form id="submit-review-form" class="space-y-3 text-xs">
          <select id="rev-stars" class="w-full rounded-xl border border-cream-300 px-3 py-2 bg-white font-bold">
            <option value="5">5/5 ممتاز</option>
            <option value="4">4/5 جيد جداً</option>
            <option value="3">3/5 مقبول</option>
            <option value="2">2/5 يحتاج تحسين</option>
            <option value="1">1/5 سيئ</option>
          </select>
          <textarea id="rev-comment" rows="2" placeholder="اكتب رأيك في الخدمة..." class="w-full rounded-xl border border-cream-300 px-3 py-2"></textarea>
          <button type="submit" class="px-5 py-2.5 rounded-xl gold-shimmer text-burgundy-900 font-black">إرسال التقييم</button>
        </form>
      </div>
    `;
  }

  function bindHandlers(req, isResident, isAssignedProvider, isAdmin) {
    container.querySelector("#back-dash-btn").onclick = () => navigate("dashboard");

    container.querySelectorAll(".life-btn").forEach((b) => {
      b.onclick = async () => {
        try {
          await apiFetch(`/requests/${requestId}/status`, {
            method: "PATCH",
            body: JSON.stringify({ status: b.dataset.next }),
          });
          showToast("تم تحديث حالة الطلب", "", "success");
          load();
        } catch (err) {
          showToast("خطأ", err.message, "error");
        }
      };
    });

    const confComp = container.querySelector("#confirm-complete-btn");
    if (confComp) {
      confComp.onclick = async () => {
        const ok = await showConfirmDialog({
          title: "تأكيد إتمام الخدمة",
          message: "هل تم تنفيذ الخدمة وتسليمها بالكامل كما هو متفق عليه؟",
          confirmLabel: "نعم، تم الإتمام",
        });
        if (!ok) return;
        try {
          await apiFetch(`/requests/${requestId}/status`, {
            method: "PATCH",
            body: JSON.stringify({ status: "confirmed_by_resident", note: "أكد الساكن استلام الخدمة" }),
          });
          showToast("تم إتمام الطلب بنجاح", "يمكنك الآن تقييم مقدم الخدمة.", "success");
          load();
        } catch (err) {
          showToast("خطأ", err.message, "error");
        }
      };
    }

    const cancelBtn = container.querySelector("#cancel-req-btn");
    if (cancelBtn) {
      cancelBtn.onclick = async () => {
        const ok = await showConfirmDialog({
          title: "إلغاء الطلب",
          message: "هل أنت متأكد من إلغاء هذا الطلب؟",
          confirmLabel: "نعم، إلغاء الطلب",
          danger: true,
        });
        if (!ok) return;
        try {
          await apiFetch(`/requests/${requestId}/status`, {
            method: "PATCH",
            body: JSON.stringify({ status: "cancelled", cancellation_reason: "إلغاء من المستخدم" }),
          });
          showToast("تم إلغاء الطلب", "", "warning");
          load();
        } catch (err) {
          showToast("تعذر الإلغاء", err.message, "error");
        }
      };
    }

    const disputeBtn = container.querySelector("#dispute-req-btn");
    if (disputeBtn) {
      disputeBtn.onclick = async () => {
        const reason = window.prompt("اكتب سبب المشكلة أو النزاع لإرساله للإدارة:");
        if (!reason) return;
        try {
          await apiFetch(`/requests/${requestId}/status`, {
            method: "PATCH",
            body: JSON.stringify({ status: "disputed", note: reason }),
          });
          showToast("تم فتح بلاغ نزاع", "ستقوم الإدارة بمراجعة الطلب والتواصل معكما.", "warning");
          load();
        } catch (err) {
          showToast("خطأ", err.message, "error");
        }
      };
    }

    container.querySelectorAll(".offer-act-btn").forEach((b) => {
      b.onclick = async () => {
        const action = b.dataset.act;
        const oid = Number(b.dataset.oid);
        let payload = { action };
        if (action === "counter") {
          const p = window.prompt("أدخل أجرة الخدمة المقترحة بالجنيه المصري:");
          if (!p) return;
          payload.counter_offer_price = Number(p);
          payload.note = "طلب تفاوض من الساكن";
        } else if (action === "accept") {
          const ok = await showConfirmDialog({
            title: "قبول عرض السعر",
            message: "سيتم تعيين مقدم الخدمة للبدء في تنفيذ طلبك فوراً.",
            confirmLabel: "قبول وتعيين",
          });
          if (!ok) return;
        }
        try {
          await apiFetch(`/requests/${requestId}/offers/${oid}/action`, {
            method: "POST",
            body: JSON.stringify(payload),
          });
          showToast("تم تحديث العرض", "", "success");
          load();
        } catch (err) {
          showToast("خطأ", err.message, "error");
        }
      };
    });

    container.querySelectorAll(".chat-offer-btn").forEach((b) => {
      b.onclick = async () => {
        try {
          await apiFetch("/chat/messages", {
            method: "POST",
            body: JSON.stringify({
              request_id: requestId,
              recipient_id: Number(b.dataset.chatProv),
              content: "مرحباً، أود الاستفسار عن عرض السعر المقدم.",
            }),
          });
          navigate("chat");
        } catch (err) {
          showToast("خطأ", err.message, "error");
        }
      };
    });

    const openChatBtn = container.querySelector("#open-req-chat-btn");
    if (openChatBtn) {
      openChatBtn.onclick = () => navigate("chat");
    }

    const billForm = container.querySelector("#submit-bill-form");
    if (billForm) {
      billForm.onsubmit = async (e) => {
        e.preventDefault();
        try {
          let receiptUrl = "";
          const f = billForm.querySelector("#bill-receipt");
          if (f?.files?.length) {
            const fd = new FormData();
            fd.append("attachment_type", "receipt");
            fd.append("file", f.files[0]);
            const up = await uploadFile(`/requests/${requestId}/attachments`, fd);
            receiptUrl = up.file_url;
          }
          await apiFetch(`/wallet/requests/${requestId}/submit-bill`, {
            method: "POST",
            body: JSON.stringify({
              items_cost: Number(billForm.querySelector("#bill-items").value || 0),
              service_fee: Number(billForm.querySelector("#bill-fee").value || 0),
              tip_amount: 0,
              receipt_url: receiptUrl,
            }),
          });
          showToast("تم إرسال الفاتورة للساكن", "", "success");
          load();
        } catch (err) {
          showToast("خطأ", err.message, "error");
        }
      };
    }

    const confBillForm = container.querySelector("#confirm-bill-form");
    if (confBillForm) {
      confBillForm.onsubmit = async (e) => {
        e.preventDefault();
        try {
          await apiFetch(`/wallet/requests/${requestId}/confirm-payment`, {
            method: "POST",
            body: JSON.stringify({
              payment_method: confBillForm.querySelector("#pay-method").value,
              tip_amount: Number(confBillForm.querySelector("#pay-tip").value || 0),
              instapay_reference: confBillForm.querySelector("#pay-ref").value || "",
            }),
          });
          showToast("تم تأكيد الفاتورة والدفع", "بانتظار توثيق استلام المبلغ.", "success");
          load();
        } catch (err) {
          showToast("خطأ", err.message, "error");
        }
      };
    }

    const verBtn = container.querySelector("#verify-pay-btn");
    if (verBtn) {
      verBtn.onclick = async () => {
        try {
          await apiFetch(`/wallet/payments/${verBtn.dataset.pid}/verify`, {
            method: "POST",
            body: JSON.stringify({ verified: true }),
          });
          showToast("تم توثيق استلام المبلغ", "تمت إضافة القيد للمحفظة المالية.", "success");
          load();
        } catch (err) {
          showToast("خطأ", err.message, "error");
        }
      };
    }

    const revForm = container.querySelector("#submit-review-form");
    if (revForm) {
      revForm.onsubmit = async (e) => {
        e.preventDefault();
        try {
          await apiFetch("/reviews", {
            method: "POST",
            body: JSON.stringify({
              request_id: requestId,
              rating: Number(revForm.querySelector("#rev-stars").value),
              comment: revForm.querySelector("#rev-comment").value,
            }),
          });
          showToast("شكراً لتقييمك", "تم نشر التقييم على ملف مقدم الخدمة.", "success");
          load();
        } catch (err) {
          showToast("خطأ", err.message, "error");
        }
      };
    }

    const addOfferBtn = container.querySelector("#detail-add-offer-btn");
    if (addOfferBtn) {
      addOfferBtn.onclick = () => navigate("dashboard");
    }
  }

  load();
}

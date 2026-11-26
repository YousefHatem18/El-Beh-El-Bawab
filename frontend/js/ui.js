export function esc(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function cleanUiText(val) {
  return String(val ?? "").replace(/[\p{Emoji_Presentation}\p{Emoji_Modifier}\p{Regional_Indicator}\uFE0F\u200D]/gu, "").trim();
}

export function dynamicFieldLabel(categories, categorySlug, fieldKey) {
  const category = categories.find((item) => item.slug === categorySlug);
  const field = category?.dynamic_schema?.find((item) => item.key === fieldKey);
  return field?.label_ar || "";
}

export function formatDynamicFieldValue(value) {
  if (value === true || value === "true") return "نعم";
  if (value === false || value === "false") return "لا";
  if (Array.isArray(value)) return value.join("، ");
  if (value && typeof value === "object") return "";
  return String(value ?? "");
}

export function formatCurrency(num) {
  const n = Number(num || 0);
  return `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })} ج.م`;
}

export function formatDateTime(ts) {
  if (!ts) return "الآن";
  try {
    const d = new Date(ts.replace(" ", "T") + (ts.includes("T") || ts.includes("Z") ? "" : "Z"));
    if (Number.isNaN(d.getTime())) return ts;
    return d.toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" });
  } catch {
    return ts;
  }
}

export function iconSvg(name, className = "w-5 h-5") {
  const paths = {
    home: '<path d="m3 10 9-7 9 7"/><path d="M5 9v12h14V9M9 21v-7h6v7"/>',
    assistant: '<path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/><path d="m19 14 .9 2.1L22 17l-2.1.9L19 20l-.9-2.1L16 17l2.1-.9z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    chat: '<path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z"/>',
    wallet: '<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 9h18M16 15h2"/>',
    building: '<rect x="4" y="3" width="16" height="18" rx="1"/><path d="M9 7h1m4 0h1M9 11h1m4 0h1M9 15h1m4 0h1M10 21v-3h4v3"/>',
    admin: '<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z"/><path d="m9 12 2 2 4-4"/>',
    user: '<path d="M20 21a8 8 0 0 0-16 0"/><circle cx="12" cy="8" r="4"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    alert: '<path d="M10.3 3.9 2.6 17.2A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4m0 4h.01"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4m0-4h.01"/>',
    service: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18m-11 0v2h4v-2"/>',
  };
  return `<svg aria-hidden="true" class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name] || paths.info}</svg>`;
}

export function showToast(title, subtitle = "", type = "info") {
  const container = document.getElementById("toast-container");
  if (!container) return;
  const colors = {
    success: "bg-emerald-950 border-emerald-400/50 text-white",
    error: "bg-burgundy-900 border-rose-400/60 text-white",
    warning: "bg-amber-950 border-gold-400/60 text-white",
    info: "bg-burgundy-900 border-gold-500/60 text-white",
  };
  const icon = type === "success" ? "check" : type === "error" || type === "warning" ? "alert" : "info";
  const toast = document.createElement("div");
  toast.className = `pointer-events-auto ${colors[type] || colors.info} border px-4 py-3 rounded-2xl shadow-xl flex items-start gap-3 transition-all`;
  toast.innerHTML = `
    <span class="shrink-0">${iconSvg(icon, "w-5 h-5")}</span>
    <div class="flex-1 min-w-0">
      <div class="text-xs font-extrabold text-gold-200">${esc(title)}</div>
      ${subtitle ? `<div class="text-xs text-cream-100/90 mt-0.5 leading-relaxed">${esc(subtitle)}</div>` : ""}
    </div>
  `;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = "0";
    setTimeout(() => toast.remove(), 250);
  }, 4200);
}

export function showConfirmDialog({ title, message, confirmLabel = "تأكيد", cancelLabel = "إلغاء", danger = false }) {
  return new Promise((resolve) => {
    const root = document.getElementById("modal-root");
    if (!root) return resolve(false);
    root.classList.remove("hidden");
    root.innerHTML = `
      <div class="bg-white rounded-3xl max-w-md w-full p-6 border border-cream-300 shadow-2xl space-y-4">
        <div class="flex items-center gap-3">
          <div class="w-11 h-11 rounded-2xl ${danger ? "bg-rose-100 text-rose-700" : "bg-burgundy-50 text-burgundy-700"} flex items-center justify-center">
            ${iconSvg(danger ? "alert" : "info", "w-5 h-5")}
          </div>
          <h3 class="text-lg font-black text-stone-900">${esc(title)}</h3>
        </div>
        <p class="text-sm text-stone-600 leading-relaxed">${esc(message)}</p>
        <div class="flex items-center gap-2 pt-2">
          <button id="dlg-confirm" type="button" class="flex-1 py-2.5 rounded-xl font-extrabold text-sm text-white ${danger ? "bg-rose-600 hover:bg-rose-700" : "bg-burgundy-700 hover:bg-burgundy-800"} transition">
            ${esc(confirmLabel)}
          </button>
          <button id="dlg-cancel" type="button" class="px-5 py-2.5 rounded-xl font-bold text-sm bg-cream-200 hover:bg-cream-300 text-stone-800 transition">
            ${esc(cancelLabel)}
          </button>
        </div>
      </div>
    `;
    const close = (ans) => {
      root.classList.add("hidden");
      root.innerHTML = "";
      resolve(ans);
    };
    root.querySelector("#dlg-confirm").onclick = () => close(true);
    root.querySelector("#dlg-cancel").onclick = () => close(false);
  });
}

export function skeletonCards(count = 3) {
  return Array.from({ length: count })
    .map(
      () => `
      <div class="bg-white rounded-2xl p-5 border border-cream-200 animate-pulse space-y-3">
        <div class="flex justify-between">
          <div class="h-4 bg-cream-200 rounded w-1/2"></div>
          <div class="h-5 bg-cream-200 rounded-full w-20"></div>
        </div>
        <div class="h-3 bg-cream-100 rounded w-5/6"></div>
        <div class="h-3 bg-cream-100 rounded w-2/3"></div>
      </div>`
    )
    .join("");
}

export function emptyState(_icon, title, subtitle = "", actionHtml = "") {
  return `
    <div class="bg-white rounded-3xl border border-dashed border-cream-300 p-10 text-center space-y-2.5">
      <div class="w-12 h-12 mx-auto rounded-2xl bg-burgundy-50 text-burgundy-700 flex items-center justify-center">${iconSvg("service", "w-6 h-6")}</div>
      <div class="text-base font-extrabold text-stone-800">${esc(title)}</div>
      ${subtitle ? `<p class="text-xs sm:text-sm text-stone-500 max-w-md mx-auto">${esc(subtitle)}</p>` : ""}
      ${actionHtml ? `<div class="pt-2">${actionHtml}</div>` : ""}
    </div>
  `;
}

export const STATUS_META = {
  draft: { label: "مسودة", cls: "bg-stone-100 text-stone-700 border-stone-300" },
  published: { label: "منشور (بانتظار العروض)", cls: "bg-amber-50 text-amber-800 border-amber-300" },
  offers_received: { label: "تم استلام عروض", cls: "bg-gold-100 text-gold-700 border-gold-400" },
  offer_accepted: { label: "تم قبول العرض", cls: "bg-sky-50 text-sky-800 border-sky-300" },
  provider_assigned: { label: "تم تعيين مقدم الخدمة", cls: "bg-sky-100 text-sky-900 border-sky-300" },
  provider_on_the_way: { label: "مقدم الخدمة في الطريق", cls: "bg-indigo-100 text-indigo-800 border-indigo-300" },
  in_progress: { label: "جاري التنفيذ", cls: "bg-purple-100 text-purple-800 border-purple-300" },
  completed_by_provider: { label: "أُنهي (بانتظار تأكيد الساكن)", cls: "bg-teal-100 text-teal-800 border-teal-300" },
  confirmed_by_resident: { label: "مكتمل ومؤكد", cls: "bg-emerald-100 text-emerald-800 border-emerald-300" },
  cancelled: { label: "ملغي", cls: "bg-rose-100 text-rose-800 border-rose-300" },
  disputed: { label: "قيد النزاع", cls: "bg-orange-100 text-orange-900 border-orange-400" },
};

export const URGENCY_META = {
  urgent: { label: "مستعجل", cls: "bg-rose-100 text-burgundy-800 border-rose-300" },
  scheduled: { label: "بموعد محدد", cls: "bg-gold-100 text-gold-700 border-gold-400" },
  normal: { label: "عادي", cls: "bg-emerald-50 text-emerald-800 border-emerald-200" },
};

export const PAYMENT_LABELS = {
  cash: "كاش",
  instapay: "إنستا باي (InstaPay)",
  wallet: "المحفظة الرقمية",
};

export const ROLE_LABELS = {
  resident: "ساكن",
  provider: "بواب / مقدم خدمة",
  building_admin: "مدير عمارة",
  super_admin: "مدير المنصة",
};

export function statusBadge(status) {
  const m = STATUS_META[status] || { label: status, cls: "bg-stone-100 text-stone-700 border-stone-300" };
  return `<span class="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-extrabold border ${m.cls}">${esc(m.label)}</span>`;
}

export function urgencyBadge(urgency) {
  const m = URGENCY_META[urgency] || URGENCY_META.normal;
  return `<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${m.cls}">${esc(m.label)}</span>`;
}

import { apiFetch } from "../api.js";
import { PAYMENT_LABELS, emptyState, esc, formatCurrency, formatDateTime, showToast, skeletonCards } from "../ui.js";

const TX_LABELS = {
  service_fee: "أجرة خدمة",
  shopping_expense: "مشتريات وعهدة",
  tip: "إكرامية",
  provider_earning: "أرباح",
  refund: "استرداد",
  wallet_topup: "شحن محفظة",
  maintenance_fee: "صيانة العمارة",
};

export async function renderWallet(container, state, navigate) {
  const { user, activeBuildingId } = state;
  container.innerHTML = `<div class="space-y-4">${skeletonCards(3)}</div>`;

  async function load() {
    try {
      const bq = activeBuildingId ? `?building_id=${activeBuildingId}` : "";
      const [summary, payments, txs] = await Promise.all([
        apiFetch(`/wallet/summary${bq}`),
        apiFetch(`/wallet/payments${bq}`),
        apiFetch(`/wallet/transactions${bq}`),
      ]);

      const isProv = user.role === "provider";
      container.innerHTML = `
        <div class="space-y-6">
          <div>
            <h1 class="text-xl sm:text-2xl font-black text-burgundy-900">المحفظة</h1>
          </div>

          <div class="grid grid-cols-3 gap-3">
            ${(isProv
              ? [
                  ["الأرباح المعتمدة", summary.total_verified_earnings],
                  ["الإكراميات", summary.total_tips],
                  ["بانتظار التحقق", summary.outstanding_receivables],
                ]
              : [
                  ["رصيد المحفظة", summary.wallet_balance],
                  ["المشتريات", summary.total_shopping_expenses],
                  ["قيد المراجعة", summary.outstanding_due],
                ]
            )
              .map(([label, v]) => `<div class="glass-card rounded-xl p-4"><div class="text-xs text-stone-500">${label}</div><div class="text-xl sm:text-2xl font-black text-burgundy-800 mt-1">${formatCurrency(v)}</div></div>`)
              .join("")}
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <!-- Payments & Bills -->
            <div class="lg:col-span-7 glass-card rounded-2xl p-5 space-y-4">
              <h3 class="font-black text-base text-burgundy-900">الفواتير</h3>
              <div class="space-y-3">
                ${
                  payments.length
                    ? payments
                        .map(
                          (p) => `
                        <div class="p-4 rounded-2xl border border-cream-300 bg-cream-50/70 space-y-2 text-xs">
                          <div class="flex items-center justify-between gap-2">
                            <button data-req="${p.request_id}" class="goto-req font-black text-sm text-burgundy-900 hover:underline">${esc(p.request_title)}</button>
                            <span class="px-2.5 py-0.5 rounded-full font-bold ${p.status === "verified_paid" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}">${esc(p.status)}</span>
                          </div>
                          <div class="flex flex-wrap gap-3 text-stone-600">
                            <span>مشتريات: <strong>${formatCurrency(p.items_cost)}</strong></span>
                            <span>أجرة خدمة: <strong>${formatCurrency(p.service_fee)}</strong></span>
                            <span>إكرامية: <strong>${formatCurrency(p.tip_amount)}</strong></span>
                            <span>الإجمالي: <strong class="text-burgundy-900">${formatCurrency(p.total_amount)}</strong></span>
                            <span>${PAYMENT_LABELS[p.payment_method] || p.payment_method}</span>
                          </div>
                        </div>`
                        )
                        .join("")
                    : emptyState("", "لا توجد فواتير بعد", "")
                }
              </div>
            </div>

            <!-- Manual Topup / Maintenance + Ledger -->
            <div class="lg:col-span-5 space-y-5">
              ${
                !isProv
                  ? `<div class="glass-card rounded-2xl p-5 space-y-3">
                      <h3 class="font-black text-sm text-burgundy-900">شحن المحفظة</h3>
                      <form id="manual-tx-form" class="space-y-3 text-xs">
                        <select id="mtx-type" class="w-full rounded-xl border border-cream-300 px-3 py-2 bg-white font-bold">
                          <option value="wallet_topup">شحن رصيد</option>
                          <option value="maintenance_fee">صيانة العمارة</option>
                        </select>
                        <div class="grid grid-cols-2 gap-2">
                          <input id="mtx-amount" type="number" min="10" value="300" required class="rounded-xl border border-cream-300 px-3 py-2" placeholder="المبلغ" />
                          <select id="mtx-method" class="rounded-xl border border-cream-300 px-3 py-2 bg-white">
                            <option value="instapay">InstaPay</option>
                            <option value="cash">كاش</option>
                          </select>
                        </div>
                        <input id="mtx-desc" type="text" required placeholder="البيان" class="w-full rounded-xl border border-cream-300 px-3 py-2" />
                        <button type="submit" class="w-full py-2.5 rounded-xl burgundy-grad text-white font-extrabold">تسجيل</button>
                      </form>
                    </div>`
                  : ""
              }

              <div class="glass-card rounded-2xl p-5 space-y-3">
                <h3 class="font-black text-sm text-burgundy-900">سجل الحركات المالية</h3>
                <div class="space-y-2 max-h-[360px] overflow-y-auto">
                  ${
                    txs.length
                      ? txs
                          .map(
                            (t) => `
                          <div class="p-3 rounded-xl bg-cream-50 border border-cream-200 flex items-center justify-between gap-2 text-xs">
                            <div>
                              <div class="font-extrabold text-stone-900">${esc(TX_LABELS[t.tx_type] || t.tx_type)} • ${esc(t.description)}</div>
                              <div class="text-[11px] text-stone-500">${esc(t.payment_method)} • ${formatDateTime(t.created_at)}</div>
                            </div>
                            <div class="font-black ${t.direction === "credit" ? "text-emerald-700" : "text-burgundy-800"} shrink-0">
                              ${t.direction === "credit" ? "+" : "-"}${formatCurrency(t.amount)}
                            </div>
                          </div>`
                          )
                          .join("")
                      : `<div class="text-xs text-stone-400 text-center py-4">لا توجد حركات مسجلة بعد</div>`
                  }
                </div>
              </div>
            </div>
          </div>
        </div>
      `;

      container.querySelectorAll(".goto-req").forEach((b) => {
        b.onclick = () => navigate(`request:${b.dataset.req}`);
      });

      const mtxForm = container.querySelector("#manual-tx-form");
      if (mtxForm) {
        mtxForm.onsubmit = async (e) => {
          e.preventDefault();
          try {
            await apiFetch("/wallet/transactions", {
              method: "POST",
              body: JSON.stringify({
                building_id: activeBuildingId,
                tx_type: mtxForm.querySelector("#mtx-type").value,
                amount: Number(mtxForm.querySelector("#mtx-amount").value),
                payment_method: mtxForm.querySelector("#mtx-method").value,
                description: mtxForm.querySelector("#mtx-desc").value,
              }),
            });
            showToast("تم تسجيل المالية", "", "success");
            load();
          } catch (err) {
            showToast("خطأ", err.message, "error");
          }
        };
      }
    } catch (err) {
      container.innerHTML = emptyState("", "تعذر تحميل المحفظة", err.message);
    }
  }

  load();
}

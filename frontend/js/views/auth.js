import { apiFetch, setToken } from "../api.js";
import { esc, showToast } from "../ui.js";

const DEMO_ACCOUNTS = [
  {
    label: "🏠 ساكن (عمارة النيل)",
    sub: "أستاذ أحمد زكي — شقة 12 • NILE-15",
    identifier: "01000000002",
    badge: "resident",
  },
  {
    label: "🏠 ساكنة أخرى (عمارة النيل)",
    sub: "مدام سعاد — شقة 20 • NILE-15",
    identifier: "01000000003",
    badge: "resident",
  },
  {
    label: "🛎️ البواب (عمارة النيل)",
    sub: "عم عبد السميع • NILE-15",
    identifier: "01000000001",
    badge: "provider",
  },
  {
    label: "🔧 فني متعدد العمارات",
    sub: "الأسطى حسن • NILE-15 & MAADI-20",
    identifier: "01000000011",
    badge: "provider",
  },
  {
    label: "🏢 مدير عمارة النيل",
    sub: "الحاج مصطفى • NILE-15",
    identifier: "01000000099",
    badge: "building_admin",
  },
  {
    label: "👑 مدير المنصة (Super Admin)",
    sub: "أحمد سامي • كل العمارات",
    identifier: "01000000000",
    badge: "super_admin",
  },
  {
    label: "🔒 ساكن عمارة معزولة (المعادي)",
    sub: "أستاذ كريم فؤاد • MAADI-20",
    identifier: "01000000022",
    badge: "resident",
  },
];

export function renderAuth(container, { initialMode = "login", onAuthenticated, navigate }) {
  let mode = initialMode; // 'login' | 'register' | 'reset'
  let resetTokenDemo = "";

  function draw() {
    container.innerHTML = `
      <div class="min-h-screen flex flex-col bg-cream-100">
        <div class="max-w-5xl w-full mx-auto px-4 py-8 flex-1 flex flex-col justify-center">
          <div class="flex items-center justify-between mb-6">
            <button id="back-home" type="button" class="flex items-center gap-2.5 text-burgundy-800 font-extrabold text-sm hover:opacity-80">
              <img src="/assets/logo.svg" class="w-10 h-10 rounded-xl shadow-sm" alt="البيه البواب" />
              <span>البيه البواب — العودة للرئيسية</span>
            </button>
            <div class="flex bg-white border border-cream-300 rounded-xl p-1 text-xs font-bold">
              <button type="button" data-mode="login" class="px-3 py-1.5 rounded-lg ${mode === "login" ? "bg-burgundy-700 text-white" : "text-stone-600"}">تسجيل الدخول</button>
              <button type="button" data-mode="register" class="px-3 py-1.5 rounded-lg ${mode === "register" ? "bg-burgundy-700 text-white" : "text-stone-600"}">حساب جديد</button>
              <button type="button" data-mode="reset" class="px-3 py-1.5 rounded-lg ${mode === "reset" ? "bg-burgundy-700 text-white" : "text-stone-600"}">نسيت كلمة المرور</button>
            </div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <!-- Form Card -->
            <div class="lg:col-span-7 glass-card rounded-3xl p-6 sm:p-8">
              ${mode === "login" ? renderLoginForm() : mode === "register" ? renderRegisterForm() : renderResetForm()}
            </div>

            <!-- Demo Quick Login Panel -->
            <div class="lg:col-span-5 burgundy-grad text-white rounded-3xl p-6 shadow-xl space-y-4">
              <div>
                <h3 class="text-base font-black text-gold-300">⚡ دخول سريع لحسابات التجربة</h3>
                <p class="text-xs text-cream-200 mt-1">اختر أي حساب لاختبار تجربة الساكن، البواب، مدير العمارة، مدير المنصة، أو عزل البيانات بين عمارتين (كلمة المرور الافتراضية: <code class="bg-black/30 px-1.5 py-0.5 rounded">Pass@123</code>)</p>
              </div>
              <div class="space-y-2 max-h-[420px] overflow-y-auto pl-1">
                ${DEMO_ACCOUNTS.map(
                  (d) => `
                  <button type="button" class="demo-login-btn w-full text-right bg-white/10 hover:bg-white/20 border border-white/15 rounded-2xl p-3 transition flex items-center justify-between gap-2" data-ident="${esc(d.identifier)}">
                    <div>
                      <div class="text-xs font-extrabold text-white">${esc(d.label)}</div>
                      <div class="text-[11px] text-cream-200 mt-0.5">${esc(d.sub)}</div>
                    </div>
                    <span class="text-[11px] font-bold bg-gold-500 text-burgundy-900 px-2.5 py-1 rounded-lg shrink-0">دخول</span>
                  </button>`
                ).join("")}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    container.querySelector("#back-home").onclick = () => navigate("landing");
    container.querySelectorAll("[data-mode]").forEach((b) => {
      b.onclick = () => {
        mode = b.dataset.mode;
        draw();
      };
    });

    container.querySelectorAll(".demo-login-btn").forEach((b) => {
      b.onclick = () => doLogin(b.dataset.ident, "Pass@123");
    });

    bindFormHandlers();
  }

  function renderLoginForm() {
    return `
      <h2 class="text-xl font-black text-burgundy-900 mb-1">مرحباً بعودتك إلى البيه البواب</h2>
      <p class="text-xs text-stone-500 mb-5">سجل الدخول برقم الهاتف أو البريد الإلكتروني</p>
      <form id="login-form" class="space-y-4">
        <div>
          <label class="block text-xs font-bold text-stone-700 mb-1">رقم الهاتف أو البريد الإلكتروني</label>
          <input id="login-ident" type="text" required placeholder="01000000002 أو ahmed.zaki@bawab.eg" class="w-full rounded-xl border border-cream-300 px-3.5 py-2.5 text-sm focus:border-burgundy-700 focus:outline-none" />
        </div>
        <div>
          <label class="block text-xs font-bold text-stone-700 mb-1">كلمة المرور</label>
          <input id="login-pass" type="password" required placeholder="••••••••" class="w-full rounded-xl border border-cream-300 px-3.5 py-2.5 text-sm focus:border-burgundy-700 focus:outline-none" />
        </div>
        <button type="submit" class="w-full py-3 rounded-xl burgundy-grad text-white font-extrabold text-sm shadow-md hover:opacity-95 transition">
          تسجيل الدخول الآن
        </button>
      </form>
    `;
  }

  function renderRegisterForm() {
    return `
      <h2 class="text-xl font-black text-burgundy-900 mb-1">إنشاء حساب جديد</h2>
      <p class="text-xs text-stone-500 mb-5">اختر نوع حسابك وانضم لعمارتك عبر كود الدعوة</p>
      <form id="register-form" class="space-y-3.5">
        <div>
          <label class="block text-xs font-bold text-stone-700 mb-1">نوع الحساب</label>
          <select id="reg-role" class="w-full rounded-xl border border-cream-300 px-3.5 py-2.5 text-sm font-bold text-burgundy-900">
            <option value="resident">🏠 ساكن (Resident)</option>
            <option value="provider">🛎️ بواب / مقدم خدمة (Bawab / Provider)</option>
            <option value="building_admin">🏢 مدير عمارة / إنشاء عمارة جديدة</option>
          </select>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold text-stone-700 mb-1">الاسم بالكامل</label>
            <input id="reg-name" type="text" required placeholder="مثال: محمد حسن" class="w-full rounded-xl border border-cream-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label class="block text-xs font-bold text-stone-700 mb-1">رقم الهاتف</label>
            <input id="reg-phone" type="text" required placeholder="01012345678" class="w-full rounded-xl border border-cream-300 px-3 py-2 text-sm" />
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold text-stone-700 mb-1">البريد الإلكتروني (اختياري)</label>
            <input id="reg-email" type="email" placeholder="name@example.com" class="w-full rounded-xl border border-cream-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label class="block text-xs font-bold text-stone-700 mb-1">كلمة المرور (6 أحرف+)</label>
            <input id="reg-pass" type="password" required minlength="6" placeholder="••••••••" class="w-full rounded-xl border border-cream-300 px-3 py-2 text-sm" />
          </div>
        </div>

        <div id="reg-join-box" class="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-cream-50 p-3 rounded-2xl border border-cream-300">
          <div>
            <label class="block text-xs font-bold text-burgundy-800 mb-1">كود دعوة العمارة</label>
            <input id="reg-invite" type="text" value="NILE-15" placeholder="NILE-15 أو MAADI-20" class="w-full rounded-xl border border-cream-300 px-3 py-2 text-sm font-mono uppercase bg-white" />
          </div>
          <div id="reg-apt-wrap">
            <label class="block text-xs font-bold text-stone-700 mb-1">رقم الشقة</label>
            <input id="reg-apt" type="text" placeholder="شقة 14" class="w-full rounded-xl border border-cream-300 px-3 py-2 text-sm bg-white" />
          </div>
          <div id="reg-floor-wrap">
            <label class="block text-xs font-bold text-stone-700 mb-1">الدور</label>
            <input id="reg-floor" type="number" min="0" value="4" class="w-full rounded-xl border border-cream-300 px-3 py-2 text-sm bg-white" />
          </div>
        </div>

        <div id="reg-provider-box" class="hidden space-y-2 bg-gold-100/50 p-3 rounded-2xl border border-gold-300">
          <label class="block text-xs font-bold text-burgundy-900">الخبرة والخدمات المقدمة</label>
          <input id="reg-bio" type="text" placeholder="مثال: بواب وخدمات منزلية خبرة ١٠ سنوات" class="w-full rounded-xl border border-cream-300 px-3 py-2 text-sm bg-white" />
        </div>

        <div id="reg-new-building-box" class="hidden space-y-2 bg-burgundy-50 p-3 rounded-2xl border border-burgundy-200">
          <div class="text-xs font-extrabold text-burgundy-900">أو تسجيل عمارة / كمبوند جديد:</div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input id="reg-bname" type="text" placeholder="اسم العمارة (اختياري للانضمام بالكود)" class="rounded-xl border border-cream-300 px-3 py-2 text-sm bg-white" />
            <input id="reg-baddr" type="text" placeholder="العنوان التفصيلي" class="rounded-xl border border-cream-300 px-3 py-2 text-sm bg-white" />
          </div>
        </div>

        <button type="submit" class="w-full py-3 rounded-xl burgundy-grad text-white font-extrabold text-sm shadow-md hover:opacity-95 transition">
          إنشاء الحساب والانضمام الآن
        </button>
      </form>
    `;
  }

  function renderResetForm() {
    return `
      <h2 class="text-xl font-black text-burgundy-900 mb-1">إعادة تعيين كلمة المرور</h2>
      <p class="text-xs text-stone-500 mb-5">أدخل رقم الهاتف أو البريد للحصول على رمز استعادة الحساب</p>
      <form id="reset-req-form" class="space-y-3 mb-6">
        <div>
          <label class="block text-xs font-bold text-stone-700 mb-1">رقم الهاتف أو البريد</label>
          <input id="reset-ident" type="text" required placeholder="01000000002" class="w-full rounded-xl border border-cream-300 px-3 py-2.5 text-sm" />
        </div>
        <button type="submit" class="w-full py-2.5 rounded-xl bg-burgundy-700 text-white font-bold text-sm">إرسال رمز الاستعادة</button>
      </form>
      ${
        resetTokenDemo
          ? `<div class="bg-gold-100 border border-gold-400 rounded-2xl p-3 text-xs mb-4">
               <strong>رمز التجربة المؤقت:</strong> <code class="font-mono select-all">${esc(resetTokenDemo)}</code>
             </div>`
          : ""
      }
      <form id="reset-confirm-form" class="space-y-3 pt-4 border-t border-cream-200">
        <div>
          <label class="block text-xs font-bold text-stone-700 mb-1">رمز الاستعادة</label>
          <input id="reset-token" type="text" required value="${esc(resetTokenDemo)}" placeholder="ألصق الرمز هنا" class="w-full rounded-xl border border-cream-300 px-3 py-2 text-sm font-mono" />
        </div>
        <div>
          <label class="block text-xs font-bold text-stone-700 mb-1">كلمة المرور الجديدة</label>
          <input id="reset-newpass" type="password" required minlength="6" placeholder="••••••••" class="w-full rounded-xl border border-cream-300 px-3 py-2 text-sm" />
        </div>
        <button type="submit" class="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold text-sm">تأكيد تغيير كلمة المرور</button>
      </form>
    `;
  }

  async function doLogin(identifier, password) {
    try {
      const res = await apiFetch("/auth/login", {
        method: "POST",
        body: JSON.stringify({ identifier, password }),
      });
      setToken(res.access_token);
      showToast("تم تسجيل الدخول بنجاح", `أهلاً بك يا ${res.user.full_name}`, "success");
      onAuthenticated(res.user);
    } catch (err) {
      showToast("تعذر تسجيل الدخول", err.message, "error");
    }
  }

  function bindFormHandlers() {
    const loginForm = container.querySelector("#login-form");
    if (loginForm) {
      loginForm.onsubmit = (e) => {
        e.preventDefault();
        doLogin(
          container.querySelector("#login-ident").value,
          container.querySelector("#login-pass").value
        );
      };
    }

    const regRole = container.querySelector("#reg-role");
    if (regRole) {
      regRole.onchange = () => {
        const val = regRole.value;
        container.querySelector("#reg-provider-box").classList.toggle("hidden", val !== "provider");
        container.querySelector("#reg-new-building-box").classList.toggle("hidden", val !== "building_admin");
        container.querySelector("#reg-apt-wrap").classList.toggle("hidden", val === "provider");
        container.querySelector("#reg-floor-wrap").classList.toggle("hidden", val === "provider");
      };
    }

    const regForm = container.querySelector("#register-form");
    if (regForm) {
      regForm.onsubmit = async (e) => {
        e.preventDefault();
        const role = container.querySelector("#reg-role").value;
        const payload = {
          full_name: container.querySelector("#reg-name").value,
          phone: container.querySelector("#reg-phone").value,
          email: container.querySelector("#reg-email").value || null,
          password: container.querySelector("#reg-pass").value,
          role,
          invite_code: container.querySelector("#reg-invite").value || null,
          apartment_number: container.querySelector("#reg-apt").value || null,
          floor_number: Number(container.querySelector("#reg-floor").value || 0),
          bio_experience: container.querySelector("#reg-bio")?.value || "",
          new_building_name: container.querySelector("#reg-bname")?.value || null,
          new_building_address: container.querySelector("#reg-baddr")?.value || null,
        };
        try {
          const res = await apiFetch("/auth/register", {
            method: "POST",
            body: JSON.stringify(payload),
          });
          setToken(res.access_token);
          showToast("تم إنشاء الحساب بنجاح 🎉", `انضممت إلى ${res.building?.name || "المنصة"}`, "success");
          onAuthenticated(res.user);
        } catch (err) {
          showToast("تعذر إنشاء الحساب", err.message, "error");
        }
      };
    }

    const resetReq = container.querySelector("#reset-req-form");
    if (resetReq) {
      resetReq.onsubmit = async (e) => {
        e.preventDefault();
        try {
          const res = await apiFetch("/auth/password-reset/request", {
            method: "POST",
            body: JSON.stringify({ identifier: container.querySelector("#reset-ident").value }),
          });
          resetTokenDemo = res.demo_reset_token || "";
          showToast("طلب الاستعادة", res.message, "info");
          draw();
        } catch (err) {
          showToast("خطأ", err.message, "error");
        }
      };
    }

    const resetConf = container.querySelector("#reset-confirm-form");
    if (resetConf) {
      resetConf.onsubmit = async (e) => {
        e.preventDefault();
        try {
          const res = await apiFetch("/auth/password-reset/confirm", {
            method: "POST",
            body: JSON.stringify({
              token: container.querySelector("#reset-token").value,
              new_password: container.querySelector("#reset-newpass").value,
            }),
          });
          showToast("تم التحديث ✅", res.message, "success");
          mode = "login";
          draw();
        } catch (err) {
          showToast("تعذر التحديث", err.message, "error");
        }
      };
    }
  }

  draw();
}

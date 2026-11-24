import { esc } from "../ui.js";

export function renderLanding(container, { categories = [], navigate }) {
  container.innerHTML = `
    <div class="min-h-screen flex flex-col bg-cream-100">
      <!-- Top Bar -->
      <header class="bg-white/90 backdrop-blur border-b border-cream-300 sticky top-0 z-30">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-18 py-3 flex items-center justify-between gap-4">
          <div class="flex items-center gap-3">
            <img src="/assets/logo.svg" alt="البيه البواب" class="w-11 h-11 rounded-xl shadow-sm" />
            <div>
              <div class="text-lg sm:text-xl font-black text-burgundy-800 leading-none">البيه البواب</div>
              <div class="text-[11px] font-bold text-gold-700 tracking-wide">EL-BEH EL-BAWAB</div>
            </div>
          </div>
          <div class="flex items-center gap-2 sm:gap-3">
            <button data-nav="auth:login" class="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-burgundy-800 hover:bg-burgundy-50 transition">
              تسجيل الدخول
            </button>
            <button data-nav="auth:register" class="px-4 sm:px-5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold text-white burgundy-grad hover:opacity-95 shadow-md transition">
              إنشاء حساب جديد
            </button>
          </div>
        </div>
      </header>

      <!-- Hero Section -->
      <section class="burgundy-grad text-white relative overflow-hidden">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div class="lg:col-span-7 space-y-6">
            <div class="inline-flex items-center gap-2 bg-white/10 border border-gold-400/40 px-3.5 py-1.5 rounded-full text-xs font-bold text-gold-200">
              <span>✨</span>
              <span>منصة SaaS متكاملة للعمارات والكمبوندات في مصر</span>
            </div>
            <h1 class="text-3xl sm:text-5xl font-black leading-tight">
              كل خدمات عمارتك في <span class="text-gold-400">أقل من دقيقة</span>.. مع البيه البواب الذكي
            </h1>
            <p class="text-cream-200 text-sm sm:text-base leading-relaxed max-w-2xl">
              منصة عربية احترافية تربط سكان العمارات والكمبوندات بحراس العقار ومقدمي الخدمات المحليين. اطلب بالعامية المصرية عبر المساعد الذكي أو النموذج التفصيلي، استقبل عروض الأسعار، تفاوض في الشات، وتابع حساباتك وفواتيرك بشفافية تامة.
            </p>
            <div class="flex flex-wrap items-center gap-3 pt-2">
              <button data-nav="auth:register" class="px-6 py-3.5 rounded-2xl gold-shimmer text-burgundy-900 font-black text-sm shadow-xl hover:scale-[1.02] transition">
                🚀 ابدأ الآن مجاناً
              </button>
              <button data-nav="auth:login" class="px-6 py-3.5 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/25 text-white font-bold text-sm transition">
                🔑 دخول الحسابات التجريبية
              </button>
            </div>
            <div class="grid grid-cols-3 gap-4 pt-4 border-t border-white/15 max-w-lg text-center sm:text-right">
              <div>
                <div class="text-xl sm:text-2xl font-black text-gold-400">١١+</div>
                <div class="text-xs text-cream-200">فئة خدمة يومية</div>
              </div>
              <div>
                <div class="text-xl sm:text-2xl font-black text-gold-400">عزل تام</div>
                <div class="text-xs text-cream-200">لكل عمارة وكمبوند</div>
              </div>
              <div>
                <div class="text-xl sm:text-2xl font-black text-gold-400">AI مصري</div>
                <div class="text-xs text-cream-200">يفهم العامية ويسأل</div>
              </div>
            </div>
          </div>

          <div class="lg:col-span-5">
            <div class="bg-cream-50 text-stone-900 rounded-3xl p-6 shadow-2xl border-2 border-gold-400/50 space-y-4">
              <div class="flex items-center justify-between border-b border-cream-200 pb-3">
                <div class="flex items-center gap-2.5">
                  <img src="/assets/logo.svg" alt="logo" class="w-10 h-10 rounded-xl" />
                  <div>
                    <div class="font-black text-sm text-burgundy-900">عم عبد السميع الذكي</div>
                    <div class="text-[11px] text-emerald-700 font-bold">● متاح الآن لخدمة عمارتك</div>
                  </div>
                </div>
                <span class="text-[11px] font-bold bg-gold-100 text-gold-700 px-2.5 py-1 rounded-full border border-gold-300">AI Assistant</span>
              </div>
              <div class="space-y-2.5 text-xs">
                <div class="bg-burgundy-700 text-white p-3 rounded-2xl rounded-tr-xs mr-6">
                  "يا عم محتاج حد يغيرلي أنبوبة البوتاجاز النهارده"
                </div>
                <div class="bg-white border border-cream-300 p-3 rounded-2xl rounded-tl-xs ml-4 space-y-1.5">
                  <div class="font-bold text-burgundy-800">فهمت طلبك يا فندم 🔥 عشان مقدم الخدمة يديك أدق سعر:</div>
                  <ul class="list-disc pr-4 text-stone-600 space-y-0.5">
                    <li>هل عندك أنبوبة فارغة للتبديل أم أنبوبة جديدة؟</li>
                    <li>هل تحتاج فحص المنظم والجلدة؟</li>
                    <li>تحب المعاد إمتى النهارده؟</li>
                  </ul>
                </div>
                <div class="bg-gold-100/70 border border-gold-300 p-3 rounded-2xl flex items-center justify-between">
                  <div>
                    <div class="font-extrabold text-burgundy-900">عرض مقدم الخدمة: ٢٥٠ ج.م</div>
                    <div class="text-[11px] text-stone-600">٥٠ ج.م خدمة + ٢٠٠ ج.م الأنبوبة • الوصول ٢٥ دقيقة</div>
                  </div>
                  <span class="px-2.5 py-1 rounded-xl bg-burgundy-700 text-white font-bold text-[11px]">قبول العرض</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Dual Experience Section -->
      <section class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-10">
        <div class="text-center max-w-2xl mx-auto space-y-2">
          <h2 class="text-2xl sm:text-3xl font-black text-burgundy-900">تجربتان منفصلتان ومصممتان لكل دور</h2>
          <p class="text-sm text-stone-600">كل حساب يمتلك لوحة تحكم وصلاحيات وتجربة استخدام مستقلة تماماً مع عزل كامل لبيانات كل عمارة</p>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div class="glass-card rounded-3xl p-6 sm:p-8 space-y-4">
            <div class="w-12 h-12 rounded-2xl bg-burgundy-100 text-burgundy-800 flex items-center justify-center text-2xl">🏠</div>
            <h3 class="text-xl font-black text-burgundy-900">واجهة الساكن (Resident)</h3>
            <ul class="space-y-2 text-sm text-stone-700">
              <li>✅ اطلب خدمتك بالعامية المصرية عبر الذكاء الاصطناعي أو النموذج الديناميكي</li>
              <li>✅ استلم عروض أسعار مفصلة وقارن بين البوابين والفنيين</li>
              <li>✅ محادثة فورية وتفاوض داخل التطبيق دون كشف رقمك الخاص</li>
              <li>✅ مراجعة الفواتير والايصالات وتأكيد الدفع (كاش / إنستا باي / محفظة)</li>
            </ul>
          </div>
          <div class="glass-card rounded-3xl p-6 sm:p-8 space-y-4">
            <div class="w-12 h-12 rounded-2xl bg-gold-100 text-gold-700 flex items-center justify-center text-2xl">🛎️</div>
            <h3 class="text-xl font-black text-burgundy-900">واجهة البواب ومقدم الخدمة (Provider)</h3>
            <ul class="space-y-2 text-sm text-stone-700">
              <li>✅ استكشف الطلبات الجديدة في العمارات المصرح لك بخدمتها (المستعجل أولاً)</li>
              <li>✅ قدّم عروض أسعار بتكلفة الخدمة + تقدير المشتريات ووقت الوصول</li>
              <li>✅ إدارة مراحل التنفيذ خطوة بخطوة ورفع فاتورة المشتريات الفعلية</li>
              <li>✅ لوحة أرباح مفصلة، إكراميات، تقييمات السكان، وحالة التواجد</li>
            </ul>
          </div>
        </div>
      </section>

      <!-- Categories Grid -->
      <section class="bg-white border-y border-cream-300 py-14">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div class="text-center space-y-2">
            <h2 class="text-2xl sm:text-3xl font-black text-burgundy-900">خدماتنا اليومية في العمارة</h2>
            <p class="text-sm text-stone-600">نماذج ذكية مخصصة لكل خدمة لضمان دقة التسعير وسرعة التنفيذ</p>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            ${categories
              .map(
                (c) => `
              <div class="rounded-2xl bg-cream-50 border border-cream-300 p-4 hover:border-burgundy-500 transition">
                <div class="text-2xl mb-2">${esc(c.icon)}</div>
                <div class="font-extrabold text-sm text-burgundy-900">${esc(c.name_ar)}</div>
                <p class="text-xs text-stone-500 mt-1 line-clamp-2">${esc(c.description_ar)}</p>
              </div>`
              )
              .join("")}
          </div>
        </div>
      </section>

      <!-- Footer -->
      <footer class="burgundy-grad text-cream-200 py-8 mt-auto">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div class="flex items-center gap-2.5">
            <img src="/assets/logo.svg" alt="logo" class="w-8 h-8 rounded-lg" />
            <span class="font-extrabold text-white">البيه البواب — El-Beh El-Bawab SaaS Platform</span>
          </div>
          <div>صُمم خصيصاً للسوق المصري • عمارات سكنية وكمبوندات معزولة البيانات</div>
        </div>
      </footer>
    </div>
  `;

  container.querySelectorAll("[data-nav]").forEach((btn) => {
    btn.addEventListener("click", () => navigate(btn.dataset.nav));
  });
}

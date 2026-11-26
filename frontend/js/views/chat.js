import { apiFetch, uploadFile } from "../api.js";
import { emptyState, esc, formatDateTime, showToast, skeletonCards } from "../ui.js";

export async function renderChat(container, state) {
  const { user } = state;
  let conversations = [];
  let activeConvId = null;
  let messages = [];

  container.innerHTML = `
    <div class="space-y-4">
      <div>
        <h1 class="text-xl sm:text-2xl font-black text-burgundy-900">المحادثات والتفاوض المباشر</h1>
        <p class="text-xs text-stone-500">تواصل مع الساكن أو مقدم الخدمة بخصوص الطلبات والعروض دون كشف رقم الهاتف</p>
      </div>
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-[540px]">
        <div id="conv-list" class="lg:col-span-4 glass-card rounded-3xl p-4 space-y-2 overflow-y-auto max-h-[560px]">
          ${skeletonCards(3)}
        </div>
        <div id="conv-thread" class="lg:col-span-8 glass-card rounded-3xl overflow-hidden flex flex-col min-h-[540px]">
          ${emptyState("", "اختر محادثة لعرض الرسائل", "تُفتح المحادثات تلقائياً عند تقديم عرض سعر على أحد الطلبات.")}
        </div>
      </div>
    </div>
  `;

  async function loadConversations() {
    try {
      conversations = await apiFetch("/chat/conversations");
      const listEl = container.querySelector("#conv-list");
      if (!conversations.length) {
        listEl.innerHTML = emptyState("", "لا توجد محادثات بعد", "تظهر المحادثات عند تقديم عروض الأسعار.");
        return;
      }
      if (!activeConvId) activeConvId = conversations[0].id;
      listEl.innerHTML = conversations
        .map((c) => {
          const peerName = c.resident_id === user.id ? c.provider_name : c.resident_name;
          const isActive = c.id === activeConvId;
          return `
            <button type="button" data-cid="${c.id}" class="conv-item w-full text-right p-3.5 rounded-2xl border transition ${isActive ? "burgundy-grad text-white border-burgundy-900" : "bg-cream-50 hover:bg-cream-100 border-cream-200"}">
              <div class="flex items-center justify-between gap-2">
                <strong class="text-xs sm:text-sm truncate">${esc(peerName)}</strong>
                ${c.unread_count > 0 ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-black bg-gold-500 text-burgundy-900">${c.unread_count}</span>` : ""}
              </div>
              <div class="text-[11px] mt-0.5 truncate ${isActive ? "text-gold-200" : "text-burgundy-700 font-bold"}">${esc(c.request_title)}</div>
              <div class="text-[11px] mt-1 truncate ${isActive ? "text-cream-200" : "text-stone-500"}">${esc(c.last_message || "")}</div>
            </button>
          `;
        })
        .join("");

      listEl.querySelectorAll(".conv-item").forEach((b) => {
        b.onclick = () => {
          activeConvId = Number(b.dataset.cid);
          loadConversations();
        };
      });
      await loadMessages();
    } catch (err) {
      container.querySelector("#conv-list").innerHTML = emptyState("", "تعذر تحميل المحادثات", err.message);
    }
  }

  async function loadMessages() {
    if (!activeConvId) return;
    const conv = conversations.find((c) => c.id === activeConvId);
    if (!conv) return;
    messages = await apiFetch(`/chat/conversations/${activeConvId}/messages`);
    const peerName = conv.resident_id === user.id ? conv.provider_name : conv.resident_name;
    const threadEl = container.querySelector("#conv-thread");

    threadEl.innerHTML = `
      <div class="burgundy-grad text-white p-4 flex items-center justify-between">
        <div>
          <div class="font-black text-sm">${esc(peerName)}</div>
          <div class="text-[11px] text-gold-200">بخصوص: ${esc(conv.request_title)}</div>
        </div>
        <span class="text-[11px] bg-white/15 px-2.5 py-1 rounded-full">طلب #${conv.request_id}</span>
      </div>

      <div id="msg-scroll" class="flex-1 p-4 space-y-3 overflow-y-auto max-h-[380px] bg-cream-50/50">
        ${messages
          .map((m) => {
            const mine = m.sender_id === user.id;
            const isSystem = m.message_type === "offer" || m.message_type === "status_update";
            return `
              <div class="flex ${mine ? "justify-end" : "justify-start"}">
                <div class="max-w-md rounded-2xl px-4 py-2.5 text-xs sm:text-sm shadow-xs ${
                  isSystem
                    ? "bg-gold-100 border border-gold-400 text-burgundy-900"
                    : mine
                    ? "bg-burgundy-700 text-white rounded-tr-xs"
                    : "bg-white border border-cream-300 text-stone-800 rounded-tl-xs"
                }">
                  ${m.attachment_url ? `<a href="${esc(m.attachment_url)}" target="_blank" class="block underline font-bold mb-1">عرض المرفق</a>` : ""}
                  <div>${esc(m.content)}</div>
                  <div class="text-[10px] mt-1 opacity-75 flex items-center justify-between gap-3">
                    <span>${formatDateTime(m.created_at)}</span>
                    ${mine ? `<span>${m.is_read ? "✓✓ مقروءة" : "✓ مُرسلة"}</span>` : ""}
                  </div>
                </div>
              </div>
            `;
          })
          .join("")}
      </div>

      <form id="chat-send-form" class="p-3 bg-white border-t border-cream-200 flex items-center gap-2">
        <label class="cursor-pointer p-2.5 rounded-xl bg-cream-100 hover:bg-cream-200 border border-cream-300 text-sm" title="إرفاق صورة">
          <span class="text-xs font-bold">إرفاق</span>
          <input id="chat-file-inp" type="file" accept="image/*" class="hidden" />
        </label>
        <input id="chat-msg-inp" type="text" required placeholder="اكتب رسالتك أو عرض التفاوض هنا..." class="flex-1 rounded-xl border border-cream-300 px-3.5 py-2.5 text-sm focus:border-burgundy-700 focus:outline-none" />
        <button type="submit" class="px-5 py-2.5 rounded-xl burgundy-grad text-white font-extrabold text-sm">إرسال</button>
      </form>
    `;

    const scrollEl = threadEl.querySelector("#msg-scroll");
    if (scrollEl) scrollEl.scrollTop = scrollEl.scrollHeight;

    threadEl.querySelector("#chat-file-inp").onchange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const fd = new FormData();
        fd.append("attachment_type", "chat_image");
        fd.append("file", file);
        const up = await uploadFile(`/requests/${conv.request_id}/attachments`, fd);
        await apiFetch("/chat/messages", {
          method: "POST",
          body: JSON.stringify({
            conversation_id: activeConvId,
            message_type: "image",
            content: "صورة مرفقة",
            attachment_url: up.file_url,
          }),
        });
        loadMessages();
      } catch (err) {
        showToast("تعذر إرسال الصورة", err.message, "error");
      }
    };

    threadEl.querySelector("#chat-send-form").onsubmit = async (e) => {
      e.preventDefault();
      const inp = threadEl.querySelector("#chat-msg-inp");
      const content = inp.value.trim();
      if (!content) return;
      inp.value = "";
      try {
        await apiFetch("/chat/messages", {
          method: "POST",
          body: JSON.stringify({ conversation_id: activeConvId, content }),
        });
        loadMessages();
      } catch (err) {
        showToast("تعذر الإرسال", err.message, "error");
      }
    };
  }

  loadConversations();
}

const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || '').trim();
const GEMINI_MODEL = (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim();

const LOCAL_REPLIES = [
  'Đang nghe đây! Bạn cần mình kiểm tra ví `/bal`, xem kèo `/bongda`, hay lắc `/taixiu`?',
  'Nếu muốn hỏi sâu hơn, cứ gõ `/ai <câu hỏi>`. Còn muốn xem đủ danh sách tiện ích thì gõ `/help`.',
  'MikaBank lo tiền & bill, MikaBot lo game/tiện ích/AI — cứ nhắn tự nhiên nhé.'
];

async function askChatbot({ prompt, userName = 'Bạn', chatTitle = 'Mikachat' }) {
  const clean = String(prompt || '').trim();
  if (!clean) {
    return { source: 'local', text: 'Bạn chưa nhập nội dung. Thử `/ai Hôm nay nên ăn gì?`.' };
  }

  if (GEMINI_API_KEY) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        GEMINI_MODEL
      )}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;

      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: {
            parts: [
              {
                text: `Bạn là trợ lý AI của Mikachat (do Minh Khang phát triển). Trả lời tiếng Việt ngắn gọn, tự nhiên, thân thiện. Người dùng: ${userName}, phòng: ${chatTitle}.`
              }
            ]
          },
          contents: [{ role: 'user', parts: [{ text: clean }] }]
        })
      });

      const data = await resp.json();
      const text =
        data?.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || '')
          .join('')
          .trim() || '';

      if (resp.ok && text) return { source: 'gemini', text };
    } catch (err) {
      console.error('Gemini fallback:', err.message);
    }
  }

  const lower = clean.toLowerCase();
  if (lower.includes('tiền') || lower.includes('số dư') || lower.includes('bill')) {
    return {
      source: 'local',
      text: 'Ví, chuyển khoản và bill giao dịch do **MikaBank** xử lý. Dùng `/bal`, `/daily`, `/work`, `/pay @ten 50000` hoặc `/bills`.'
    };
  }
  if (lower.includes('bóng đá') || lower.includes('kèo') || lower.includes('cược')) {
    return {
      source: 'local',
      text: 'Xem lịch kèm mã trận bằng `/bongda`, đặt kèo bằng `/cuoc 01 doi1 50000`, xem vé bằng `/ve`.'
    };
  }
  if (lower.includes('tài xỉu') || lower.includes('taixiu')) {
    return {
      source: 'local',
      text: 'Dùng `/taixiu tai 20000` hoặc `/taixiu xiu 20000` để tung 3 xúc xắc và đối soát qua MikaBank.'
    };
  }

  return { source: 'local', text: LOCAL_REPLIES[Math.floor(Math.random() * LOCAL_REPLIES.length)] };
}

module.exports = { askChatbot };

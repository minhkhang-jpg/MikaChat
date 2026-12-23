const db = require('./db');

const CURRENCY = 'MikaCoin';

const BOT_STYLE = {
  bank: {
    id: 'mikabank',
    name: 'MikaBank',
    badge: '🏦',
    accent: '#10b981',
    gradient: 'linear-gradient(135deg,#059669,#10b981,#34d399)'
  },
  game: {
    id: 'mikabot',
    name: 'MikaBot',
    badge: '⚡',
    accent: '#8b5cf6',
    gradient: 'linear-gradient(135deg,#ec4899,#8b5cf6,#3b82f6)'
  },
  system: {
    id: 'system',
    name: 'Hệ Thống Mikachat',
    badge: '🔔',
    accent: '#f59e0b',
    gradient: 'linear-gradient(135deg,#f97316,#f59e0b,#eab308)'
  }
};

const YAPPING_LINES = [
  'Hôm nay deadline có chạy kịp không hay lại mở nhạc chill rồi ngồi nhìn trần?',
  'Cược ít thôi, giữ vốn 1.000.000 MikaCoin còn đi làm /work chứ đừng all-in lúc 1h sáng.',
  'Ai bảo nhắn tin là không có drama, chỉ thiếu mỗi một kèo /bongda với /taixiu thôi.',
  'Lưu bằng Turso rồi nên máy chủ Render ngủ thoải mái, mở lại vẫn còn nguyên tin nhắn!'
];

const MATCHES = [
  { code: '01', league: 'Ngoại Hạng Anh', home: 'Arsenal', away: 'Chelsea', timeVN: '02:30 (24/12)', odds: { doi1: 1.85, hoa: 3.4, doi2: 4.1 } },
  { code: '02', league: 'La Liga', home: 'Real Madrid', away: 'Atletico', timeVN: '03:00 (24/12)', odds: { doi1: 1.75, hoa: 3.6, doi2: 4.5 } },
  { code: '03', league: 'V-League 1', home: 'CAHN', away: 'HAGL', timeVN: '18:00 (24/12)', odds: { doi1: 1.9, hoa: 3.2, doi2: 3.9 } },
  { code: '04', league: 'Serie A', home: 'Inter', away: 'Milan', timeVN: '02:45 (25/12)', odds: { doi1: 2.1, hoa: 3.3, doi2: 3.4 } }
];

function formatCoin(n) {
  return `${Number(n || 0).toLocaleString('vi-VN')} ${CURRENCY}`;
}

function botCard(botKey, title, lines, extra = {}) {
  const style = BOT_STYLE[botKey];
  return {
    bot: style,
    theme: { accent: style.accent, gradient: style.gradient, vibrant: true },
    title,
    lines,
    ...extra
  };
}

async function handleCommand({ chatId = 'main', userId = 'demo_user', userName = 'Minh Khang', text = '' }) {
  const raw = text.trim();
  const [cmdRaw, ...args] = raw.split(/\s+/);
  const cmd = (cmdRaw || '').toLowerCase();
  const replies = [];
  const user = await db.ensureUser(userId, userId, userName);
  const displayName = user.display_name || userName;

  switch (cmd) {
    case '/help':
      replies.push(botCard('system', '🌈 BẢNG LỆNH MIKACHAT', [
        '🏦 **MikaBank (Tiền tệ & Bill)**: `/bal` `/daily` `/work` `/pay @ten tiền` `/top` `/bills`',
        '⚡ **MikaBot (Dịch vụ & Game)**: `/yapping` `/time` `/bongda` `/cuoc <mã> <doi1|hoa|doi2> <tiền>` `/ve` `/taixiu <tai|xiu> <tiền>` `/baucua` `/chest` `/dice` `/flip` `/poll <câu hỏi>` `/nick <tên mới>` `/bg <màu>` `/pin <nội dung>`',
        '🔔 **Hệ thống**: `/clear` `/help`'
      ]));
      break;

    case '/bal':
      replies.push(botCard('bank', '💳 SỐ DƯ MIKABANK', [
        `Tài khoản **${displayName}**: **${formatCoin(user.balance)}**`
      ]));
      break;

    case '/daily': {
      const bonus = 150_000;
      const res = await db.adjustBalance(userId, bonus, {
        type: 'REWARD',
        sender: 'MikaBank Treasury',
        receiver: displayName,
        reason: 'Điểm danh /daily'
      });
      replies.push(botCard('bank', '🎁 QUÀ ĐIỂM DANH', [
        `Bạn nhận được **${formatCoin(bonus)}** từ MikaBank.`
      ], { bill: res.bill }));
      break;
    }

    case '/work': {
      const pay = 75_000;
      const res = await db.adjustBalance(userId, pay, {
        type: 'REWARD',
        sender: 'MikaBank Payroll',
        receiver: displayName,
        reason: 'Hoàn thành /work'
      });
      replies.push(botCard('bank', '💼 LƯƠNG /WORK', [
        `Chăm chỉ cày cuốc! Nhận **${formatCoin(pay)}** vào ví.`
      ], { bill: res.bill }));
      break;
    }

    case '/pay': {
      const target = args[0] || '';
      const amount = Number(args[1]);
      if (!target || !Number.isFinite(amount) || amount <= 0) {
        replies.push(botCard('bank', '⚠️ CÚ PHÁP /pay', ['Dùng: `/pay @ten 25000`']));
        break;
      }
      const res = await db.adjustBalance(userId, -amount, {
        type: 'TRANSFER',
        sender: displayName,
        receiver: target,
        reason: `Chuyển khoản tới ${target}`
      });
      if (!res.ok) {
        replies.push(botCard('bank', '❌ GIAO DỊCH TỪ CHỐI', [`Không đủ **${CURRENCY}** (hiện còn ${formatCoin(res.balance)}).`]));
        break;
      }
      replies.push(botCard('bank', '💸 CHUYỂN TIỀN THÀNH CÔNG', [
        `**${displayName}** đã chuyển **${formatCoin(amount)}** cho **${target}**.`
      ], { bill: res.bill }));
      break;
    }

    case '/top': {
      const rows = await db.getTopUsers(10);
      replies.push(botCard('bank', '🏆 BẢNG XẾP HẠNG ĐẠI GIA',
        rows.map((r, i) => `${i + 1}. **${r.display_name}** — ${formatCoin(r.balance)}`)
      ));
      break;
    }

    case '/bills': {
      const rows = await db.getRecentBills(userId, 5);
      replies.push(botCard('bank', '🧾 5 BILL GẦN NHẤT',
        rows.length
          ? rows.map((b) => `• \`${b.receipt_id}\` | ${b.sender} → ${b.receiver}: **${formatCoin(b.amount)}** (${b.reason})`)
          : ['Chưa có bill giao dịch nào.']
      ));
      break;
    }

    case '/time': {
      const now = new Date().toLocaleString('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh',
        weekday: 'long',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
      replies.push(botCard('game', '🕒 ĐỒNG HỒ HỆ THỐNG', [`Bây giờ (GMT+7): **${now}**`]));
      break;
    }

    case '/yapping': {
      const line = YAPPING_LINES[Math.floor(Math.random() * YAPPING_LINES.length)];
      replies.push(botCard('game', '🎤 YAPPING MODE ON', [line]));
      break;
    }

    case '/bongda':
      replies.push(botCard('game', '⚽ LỊCH BÓNG ĐÁ SẮP DIỄN RA',
        MATCHES.map((m) => `#${m.code} • **${m.home} vs ${m.away}** (${m.league}) — ⏰ ${m.timeVN} | Tỷ lệ: ${m.odds.doi1} / ${m.odds.hoa} / ${m.odds.doi2}`)
      ));
      break;

    case '/cuoc': {
      const [code, side, amtRaw] = args;
      const amount = Number(amtRaw);
      const match = MATCHES.find((m) => m.code === (code || '').replace('#', ''));
      if (!match || !['doi1', 'hoa', 'doi2'].includes(side) || !Number.isFinite(amount) || amount <= 0) {
        replies.push(botCard('game', '⚠️ CÚ PHÁP /cuoc', ['Dùng: `/cuoc 01 doi1 50000` (cửa: `doi1`, `hoa`, `doi2`)']));
        break;
      }
      const orderRef = `BET-${match.code}-${Date.now().toString(36).toUpperCase()}`;
      const debit = await db.adjustBalance(userId, -amount, {
        type: 'BET_DEBIT',
        sender: displayName,
        receiver: 'MikaBank Escrow',
        reason: `Kèo bóng đá #${match.code} (${side})`,
        botOrderRef: orderRef
      });
      if (!debit.ok) {
        replies.push(botCard('bank', '❌ KHÔNG ĐỦ SỐ DƯ', [`Số dư hiện tại: **${formatCoin(debit.balance)}**`]));
        break;
      }
      await db.saveTicket({
        orderRef,
        chatId,
        userId,
        matchCode: match.code,
        matchLabel: `${match.home} vs ${match.away}`,
        side,
        amount
      });
      replies.push(
        botCard('game', '🎟️ MIKABOT NHẬN KÈO', [`Đã khóa vé **${orderRef}** cho trận #${match.code} (${match.home} vs ${match.away}, cửa \`${side}\`).`]),
        botCard('bank', '🧾 BILL KHOÁ TIỀN CƯỢC', [`MikaBank đã trừ **${formatCoin(amount)}** theo lệnh của MikaBot.`], { bill: debit.bill })
      );
      break;
    }

    case '/ve': {
      const rows = await db.getUserTickets(userId, 8);
      replies.push(botCard('game', '🎫 VÉ CƯỢC CỦA BẠN',
        rows.length
          ? rows.map((t) => `• \`${t.order_ref}\` | #${t.match_code} ${t.match_label} (${t.side}) — **${formatCoin(t.amount)}** [${t.status}]`)
          : ['Bạn chưa đặt vé nào. Gõ `/bongda` rồi `/cuoc 01 doi1 50000`.']
      ));
      break;
    }

    case '/taixiu': {
      const side = (args[0] || '').toLowerCase();
      const amount = Number(args[1] || 0);
      const d1 = 1 + Math.floor(Math.random() * 6);
      const d2 = 1 + Math.floor(Math.random() * 6);
      const d3 = 1 + Math.floor(Math.random() * 6);
      const sum = d1 + d2 + d3;
      const result = sum >= 11 ? 'tai' : 'xiu';
      const lines = [`🎲 Xúc xắc: **${d1} - ${d2} - ${d3}** (Tổng **${sum}**) → **${result.toUpperCase()}**`];

      if (['tai', 'xiu'].includes(side) && amount > 0) {
        const orderRef = `TX-${Date.now().toString(36).toUpperCase()}`;
        const debit = await db.adjustBalance(userId, -amount, {
          type: 'BET_DEBIT',
          sender: displayName,
          receiver: 'MikaBank Escrow',
          reason: `Tài Xỉu (${side.toUpperCase()})`,
          botOrderRef: orderRef
        });
        if (!debit.ok) {
          replies.push(botCard('bank', '❌ KHÔNG ĐỦ TIỀN CƯỢC', [`Còn ${formatCoin(debit.balance)}.`]));
          break;
        }
        replies.push(botCard('bank', '🧾 BILL CƯỢC TÀI XỈU', [`Khóa **${formatCoin(amount)}** theo lệnh MikaBot.`], { bill: debit.bill }));
        if (side === result) {
          const payout = amount * 2;
          const credit = await db.adjustBalance(userId, payout, {
            type: 'BET_WIN',
            sender: 'MikaBank Vault',
            receiver: displayName,
            reason: `Thắng Tài Xỉu ${orderRef}`,
            botOrderRef: orderRef
          });
          lines.push(`🏆 Bạn thắng **${formatCoin(payout)}**!`);
          replies.push(botCard('game', '🎲 KẾT QUẢ TÀI XỈU', lines));
          replies.push(botCard('bank', '🧾 BILL TRẢ THƯỞNG', [`MikaBank cộng **${formatCoin(payout)}**.`], { bill: credit.bill }));
          break;
        }
        lines.push(`💥 Hụt kèo ${side.toUpperCase()}, mất **${formatCoin(amount)}**.`);
      }
      replies.push(botCard('game', '🎲 KẾT QUẢ TÀI XỈU', lines));
      break;
    }

    case '/baucua': {
      const faces = ['Bầu', 'Cua', 'Tôm', 'Cá', 'Gà', 'Nai'];
      const picked = [0, 1, 2].map(() => faces[Math.floor(Math.random() * faces.length)]);
      replies.push(botCard('game', '🦀 BẦU CUA LẮC NHANH', [`Kết quả: **${picked.join(' • ')}**.`]));
      break;
    }

    case '/chest': {
      const rewards = ['Sticker Hiếm', 'Huy Hiệu Đêm Khuya', 'Theme Neon', 'Vé May Mắn'];
      const item = rewards[Math.floor(Math.random() * rewards.length)];
      replies.push(botCard('game', '📦 MỞ RƯƠNG MIKABOT', [`Bạn nhận được vật phẩm: **${item}**.`]));
      break;
    }

    case '/dice': {
      const roll = 1 + Math.floor(Math.random() * 6);
      replies.push(botCard('game', '🎲 ĐỔ XÚC XẮC', [`Bạn tung được mặt **${roll}**.`]));
      break;
    }

    case '/flip': {
      const coin = Math.random() < 0.5 ? 'Sấp' : 'Ngửa';
      replies.push(botCard('game', '🪙 TUNG ĐỒNG XU', [`Kết quả: **${coin}**.`]));
      break;
    }

    case '/poll': {
      const question = args.join(' ').trim();
      if (!question) {
        replies.push(botCard('game', '⚠️ CÚ PHÁP /poll', ['Dùng: `/poll Tối nay ăn gì?`']));
        break;
      }
      await db.savePoll(chatId, question, displayName);
      replies.push(botCard('game', '📊 BÌNH CHỌN MỚI', [`**${question}**`, `Người tạo: ${displayName}`]));
      break;
    }

    case '/nick': {
      const newName = args.join(' ').trim();
      if (!newName) {
        replies.push(botCard('game', '⚠️ CÚ PHÁP /nick', ['Dùng: `/nick Tên mới của bạn`']));
        break;
      }
      await db.updateDisplayName(userId, newName);
      replies.push(botCard('game', '🏷️ ĐỔI BIỆT DANH', [`Đã cập nhật tên hiển thị thành **${newName}**.`]));
      break;
    }

    case '/bg': {
      const color = args.join(' ').trim() || 'indigo';
      replies.push(botCard('game', '🎨 ĐỔI NỀN CHAT', [`Đã áp dụng nền **${color}** trên giao diện.`], { action: { type: 'SET_BG', value: color } }));
      break;
    }

    case '/pin': {
      const pinText = args.join(' ').trim();
      if (!pinText) {
        replies.push(botCard('game', '⚠️ CÚ PHÁP /pin', ['Dùng: `/pin Nội dung cần ghim`']));
        break;
      }
      replies.push(botCard('game', '📌 ĐÃ GHIM TIN NHẮN', [`**${pinText}**`], { action: { type: 'SET_PIN', value: pinText } }));
      break;
    }

    case '/clear':
      await db.clearChatMessages(chatId);
      replies.push(botCard('system', '🧹 ĐÃ DỌN LỊCH SỬ CHAT', ['Khung chat đã được làm sạch trên cơ sở dữ liệu.'], { action: { type: 'CLEAR_CHAT' } }));
      break;

    default:
      replies.push(botCard('system', '✨ LỆNH CHƯA HỖ TRỢ', [`Chưa có lệnh \`${cmd}\`. Gõ \`/help\` để xem toàn bộ danh sách.`]));
  }

  return replies;
}

module.exports = { handleCommand, BOT_STYLE, MATCHES, CURRENCY };

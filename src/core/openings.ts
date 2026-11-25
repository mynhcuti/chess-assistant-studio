import type { OpeningInfo } from './types';

/**
 * Từ điển Khai cuộc ECO (theo phần bàn cờ đầu tiên của chuỗi FEN).
 * Nhận diện tức thì không cần kết nối mạng.
 */
const OPENING_BY_PLACEMENT: Record<string, OpeningInfo> = {
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR': {
    eco: 'A00',
    name: 'Starting Position',
    viName: 'Thế cờ xuất phát',
    plan: 'Kiểm soát trung tâm bằng tốt (e4 hoặc d4), phát triển Mã trước Tượng và chuẩn bị nhập thành sớm.',
  },
  'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR': {
    eco: 'B00',
    name: "King's Pawn Opening",
    viName: 'Khai cuộc Tốt cánh Vua (1.e4)',
    plan: 'Mở đường chéo cho Hậu và Tượng trắng, kiểm soát ô d5 và f5.',
  },
  'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR': {
    eco: 'D00',
    name: "Queen's Pawn Opening",
    viName: 'Khai cuộc Tốt cánh Hậu (1.d4)',
    plan: 'Xây dựng trung tâm vững chắc với quân Hậu bảo vệ tốt d4, hướng tới thế trận chiến lược lâu dài.',
  },
  'rnbqkbnr/pppppppp/8/8/2P5/8/PP1PPPPP/RNBQKBNR': {
    eco: 'A10',
    name: 'English Opening',
    viName: 'Khai cuộc Anh (1.c4)',
    plan: 'Kiểm soát ô trung tâm d5 từ cánh, thường kết hợp fianchetto Tượng trắng tại g2.',
  },
  'rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R': {
    eco: 'A04',
    name: 'Réti Opening',
    viName: 'Khai cuộc Réti (1.Nf3)',
    plan: 'Khai cuộc linh hoạt (Hypermodern), ngăn Đen đẩy e5 tự do và giữ nhiều lựa chọn cấu trúc tốt.',
  },
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR': {
    eco: 'C20',
    name: 'Open Game',
    viName: 'Khai cuộc Thoáng (1.e4 e5)',
    plan: 'Phát triển nhanh các quân nhẹ, tranh chấp quyền kiểm soát trung tâm và cột e.',
  },
  'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR': {
    eco: 'B20',
    name: 'Sicilian Defense',
    viName: 'Phòng thủ Hòa Lan Đảo / Sicilian (1...c5)',
    plan: 'Đen tạo thế bất đối xứng để phản công cánh Hậu qua cột mở c; Trắng thường chuẩn bị d4 mở trung tâm.',
  },
  'rnbqkbnr/pppp1ppp/4p3/8/4P3/8/PPPP1PPP/RNBQKBNR': {
    eco: 'C00',
    name: 'French Defense',
    viName: 'Phòng thủ Pháp (1...e6)',
    plan: 'Đen chuẩn bị thúc d5 thách thức tốt e4, chấp nhận Tượng ô trắng c8 tạm thời bị hạn chế.',
  },
  'rnbqkbnr/pp1ppppp/2p5/8/4P3/8/PPPP1PPP/RNBQKBNR': {
    eco: 'B10',
    name: 'Caro-Kann Defense',
    viName: 'Phòng thủ Caro-Kann (1...c6)',
    plan: 'Đen xây dựng điểm tựa d5 chắc chắn đồng thời giữ đường mở cho Tượng c8 phát triển ra ngoài dây tốt.',
  },
  'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR': {
    eco: 'B01',
    name: 'Scandinavian Defense',
    viName: 'Phòng thủ Bắc Âu / Scandinavian (1...d5)',
    plan: 'Đen thách thức tốt e4 ngay lập tức; Trắng lợi nhịp phát triển Mã Nc3 truy đuổi Hậu đen.',
  },
  'rnbqkbnr/ppp1pppp/3p4/8/4P3/8/PPPP1PPP/RNBQKBNR': {
    eco: 'B07',
    name: 'Pirc Defense',
    viName: 'Phòng thủ Pirc (1...d6)',
    plan: 'Đen nhường trung tâm tạm thời để fianchetto Tượng g7 rồi đánh phá trung tâm Trắng bằng c5 hoặc e5.',
  },
  'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R': {
    eco: 'C50',
    name: 'Italian Game',
    viName: 'Ván cờ Ý (Italian Game)',
    plan: 'Nhắm trực tiếp vào điểm yếu f7 của Đen, chuẩn bị c3-d4 xây trung tâm mạnh và nhập thành nhanh.',
  },
  'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R': {
    eco: 'C53',
    name: 'Giuoco Piano',
    viName: 'Ván cờ Ý tĩnh lặng (Giuoco Piano)',
    plan: 'Đấu trí chiến lược quanh việc đẩy c3-d4 hoặc triển khai d3 kèm điều chuyển Mã cánh Vua.',
  },
  'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R': {
    eco: 'C55',
    name: 'Two Knights Defense',
    viName: 'Phòng thủ Hai Mã (Two Knights)',
    plan: 'Thế trận sắc bén: Trắng có thể dâng Ng5 công kích f7 hoặc chơi d3 bền chắc.',
  },
  'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R': {
    eco: 'C60',
    name: 'Ruy Lopez (Spanish Opening)',
    viName: 'Khai cuộc Tây Ban Nha (Ruy Lopez)',
    plan: 'Gây áp lực gián tiếp lâu dài lên tốt e5 thông qua Mã c6, kết hợp nhập thành và Re1.',
  },
  'r1bqkbnr/1ppp1ppp/p1n5/4p3/B3P3/5N2/PPPP1PPP/RNBQK2R': {
    eco: 'C70',
    name: 'Ruy Lopez: Morphy Defense',
    viName: 'Tây Ban Nha: Phòng thủ Morphy (3...a6)',
    plan: 'Đen hỏi ý kiến Tượng b5 để giữ lựa chọn đẩy b5 giải tỏa ghim khi cần thiết.',
  },
  'r1bqkbnr/pppp1ppp/2n5/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R': {
    eco: 'C45',
    name: 'Scotch Game',
    viName: 'Ván cờ Scotland (Scotch Game)',
    plan: 'Trắng mở toang trung tâm ngay từ nước thứ 3 để giải phóng toàn bộ đường chéo cho hai Tượng.',
  },
  'rnbqkb1r/pppp1ppp/5n2/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R': {
    eco: 'C42',
    name: "Petrov's Defense",
    viName: 'Phòng thủ Nga (Petrov Defense)',
    plan: 'Đen phản kích thẳng vào tốt e4 để hướng tới thế cờ cân bằng, cực kỳ vững chắc.',
  },
  'rnbqkbnr/pppp1ppp/8/4p3/4PP2/8/PPPP2PP/RNBQKBNR': {
    eco: 'C30',
    name: "King's Gambit",
    viName: 'Gambit Vua (1.e4 e5 2.f4)',
    plan: 'Thí tốt cánh để xóa tốt e5 của Đen, mở cột f tấn công dữ dội ngay sau khi nhập thành ngắn.',
  },
  'rnbqkbnr/pp2pppp/3p4/2p5/3PP3/5N2/PPP2PPP/RNBQKB1R': {
    eco: 'B50',
    name: 'Open Sicilian',
    viName: 'Sicilian Mở (Open Sicilian)',
    plan: 'Trắng có ưu thế không gian và phát triển quân nhanh; Đen có cấu trúc tốt trung tâm mạnh hơn về lâu dài.',
  },
  'rnbqkb1r/1p2pppp/p2p1n2/8/3NP3/2N5/PPP2PPP/R1BQKB1R': {
    eco: 'B90',
    name: 'Sicilian Defense: Najdorf Variation',
    viName: 'Sicilian: Biến thể Najdorf',
    plan: 'Kiểm soát ô b5, chuẩn bị e5 hoặc e6 tùy theo cách Trắng bố trí Tượng tại e3, g5 hay c4.',
  },
  'r1bqkb1r/pp2pppp/2np1n2/8/3NP3/2N5/PPP2PPP/R1BQKB1R': {
    eco: 'B70',
    name: 'Sicilian Defense: Classical / Dragon Setup',
    viName: 'Sicilian: Cổ điển / Chuẩn bị Rồng',
    plan: 'Nếu Đen đi g6 sẽ chuyển sang Biến thể Con Rồng với đường chéo h8-a1 rực lửa.',
  },
  'rnbqkbnr/pp1ppppp/8/2p5/4P3/2P5/PP1P1PPP/RNBQKBNR': {
    eco: 'B22',
    name: 'Sicilian Defense: Alapin Variation',
    viName: 'Sicilian: Biến thể Alapin (2.c3)',
    plan: 'Trắng chuẩn bị xây cặp tốt trung tâm nguyên vẹn d4-e4, tránh các biến lý thuyết phức tạp của Sicilian Mở.',
  },
  'rnbqkbnr/ppp1pppp/8/3p4/2PP4/8/PP2PPPP/RNBQKBNR': {
    eco: 'D06',
    name: "Queen's Gambit",
    viName: 'Gambit Hậu (Queen’s Gambit)',
    plan: 'Trắng dùng tốt cánh c4 công kích tốt trung tâm d5 để chiếm quyền kiểm soát khu vực trung tâm.',
  },
  'rnbqkbnr/ppp2ppp/4p3/3p4/2PP4/8/PP2PPPP/RNBQKBNR': {
    eco: 'D30',
    name: "Queen's Gambit Declined",
    viName: 'Gambit Hậu Từ chối (QGD)',
    plan: 'Đen giữ vững chốt d5; kế hoạch chuẩn của Đen là nhập thành rồi tìm thời điểm phá c5 hoặc e5.',
  },
  'rnbqkbnr/pp2pppp/2p5/3p4/2PP4/8/PP2PPPP/RNBQKBNR': {
    eco: 'D10',
    name: 'Slav Defense',
    viName: 'Phòng thủ Slav (2...c6)',
    plan: 'Đen củng cố d5 bằng tốt c6 mà vẫn để ngỏ đường cho Tượng c8 phát triển lên f5 hoặc g4.',
  },
  'rnbqkbnr/ppp1pppp/8/8/2pP4/8/PP2PPPP/RNBQKBNR': {
    eco: 'D20',
    name: "Queen's Gambit Accepted",
    viName: 'Gambit Hậu Chấp nhận (QGA)',
    plan: 'Đen ăn tốt tạm thời để phát triển quân tự do rồi phản kích trung tâm bằng c5.',
  },
  'rnbqkb1r/pppppp1p/5np1/8/2PP4/8/PP2PPPP/RNBQKBNR': {
    eco: 'E60',
    name: "King's Indian Defense",
    viName: 'Phòng thủ Ấn Độ cánh Vua (KID)',
    plan: 'Đen nhường trung tâm cho Trắng để phản công cánh Vua bằng e5, f5; Trắng thường công phá cánh Hậu bằng c5.',
  },
  'rnbqk2r/pppp1ppp/4pn2/8/1bPP4/2N5/PP2PPPP/R1BQKBNR': {
    eco: 'E20',
    name: 'Nimzo-Indian Defense',
    viName: 'Phòng thủ Nimzo-Ấn Độ',
    plan: 'Đen ghim Mã c3 để khống chế ô e4 và sẵn sàng làm chồng tốt cánh Hậu của Trắng.',
  },
  'rnbqkb1r/ppp1pppp/5n2/3p4/3P1B2/5N2/PPP1PPPP/RN1QKB1R': {
    eco: 'D02',
    name: 'London System',
    viName: 'Hệ thống Luân Đôn (London System)',
    plan: 'Xây dựng cấu trúc tam giác tốt c3-d4-e3 cực kỳ chắc chắn, cắm Mã tiền đồn e5 và mở đợt công cánh Vua.',
  },
  'rnbqkbnr/ppppp1pp/8/5p2/3P4/8/PPP1PPPP/RNBQKBNR': {
    eco: 'A80',
    name: 'Dutch Defense',
    viName: 'Phòng thủ Hà Lan (1.d4 f5)',
    plan: 'Đen tranh đoạt ô e4 ngay từ đầu để hướng tới lối đánh đôi công cánh Vua.',
  },
};

export function detectOpening(fen: string): OpeningInfo | null {
  if (!fen) return null;
  const placement = fen.trim().split(/\s+/)[0];
  return OPENING_BY_PLACEMENT[placement] ?? null;
}

export const TACTICAL_HANDBOOK: ReadonlyArray<{
  title: string;
  badge: string;
  summary: string;
  tip: string;
}> = [
  {
    title: 'Đòn chạc đôi (Fork)',
    badge: ' Hơn chất',
    summary: 'Một quân (đặc biệt là Mã hoặc Tốt) đồng thời uy hiếp hai mục tiêu giá trị cao của đối phương.',
    tip: 'Hãy chú ý khi Vua và Hậu hoặc Vua và Xe đối phương đứng trên các ô cùng màu — đó là mỏ vàng cho quân Mã.',
  },
  {
    title: 'Đòn ghim (Pin) & Xiên (Skewer)',
    badge: 'Khống chế',
    summary: 'Tượng, Xe hoặc Hậu khóa cứng quân đứng trước để đe dọa quân giá trị lớn nằm ngay phía sau trên cùng tuyến.',
    tip: 'Khi ghim được một quân, đừng vội ăn ngay — hãy chồng thêm quân thứ hai tấn công quân đang bị ghim (“Pile up on the pinned piece”).',
  },
  {
    title: 'Tấn công mở & Chiếu mở (Discovered Attack)',
    badge: 'Đột kích',
    summary: 'Di chuyển một quân che chắn để bất ngờ mở hỏa lực của Xe, Tượng hoặc Hậu phía sau.',
    tip: 'Chiếu kép (Double Check) là vũ khí tối thượng: đối phương không thể ăn quân chiếu hay che chắn, bắt buộc phải chạy Vua.',
  },
  {
    title: 'Đánh lạc hướng (Deflection) & Quá tải',
    badge: 'Phá phòng ngự',
    summary: 'Thí quân hoặc tạo mối đe dọa buộc quân bảo vệ duy nhất của đối phương phải rời vị trí trọng yếu.',
    tip: 'Trước khi tung đòn phối hợp, luôn tự hỏi: “Quân nào của đối thủ đang gánh hai nhiệm vụ cùng lúc?”.',
  },
  {
    title: 'Chiếu hết hàng ngang đáy (Back-rank Mate)',
    badge: 'Chiếu bí',
    summary: 'Xe hoặc Hậu đột nhập hàng 1 hoặc 8 khi Vua đối phương bị chính 3 quân tốt nhập thành chặn kín đường thoát.',
    tip: 'Mở “cửa sổ thông hơi” (h3 hoặc g3) đúng lúc ở trung-tàn cuộc sẽ giải phóng hoàn toàn Xe của bạn khỏi nhiệm vụ canh hàng đáy.',
  },
];

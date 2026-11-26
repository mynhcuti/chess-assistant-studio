# NovaChess Studio — Trợ lý Cờ Vua & AI Coach

Tiện ích mở rộng trình duyệt (Chrome Extension **Manifest V3**) phân tích cờ vua thời gian thực được xây dựng sạch sẽ bằng **TypeScript + Vite**, kết hợp kiến trúc **AI 2 tầng**: động cơ **Stockfish 19.0.1 WebAssembly** chạy cục bộ (offline) và **Huấn luyện viên AI (LLM)** giải thích chiến thuật bằng tiếng Việt tự nhiên.

---

## Tính năng nổi bật

- **Đa nền tảng tự động**: Hỗ trợ đồng thời **Chess.com** và **Lichess.org** (ván đấu trực tiếp, đánh với máy, giải thế cờ Puzzle và phân tích ván đấu).
- **Đánh giá ván đấu sau trận (Game Review & Accuracy %)**:
  - Phân loại chất lượng từng nước đi chuẩn Chess.com: **Thiên tài (!!) · Xuất sắc (!) · Tối ưu nhất (★) · Rất tốt (✓) · Tốt (•) · Sách lý thuyết (📖) · Kém chính xác (?!) · Sai lầm (?) · Bỏ lỡ thắng (–+) · Sai lầm nghiêm trọng (??)**.
  - Tính điểm độ chính xác % (**CAPS Accuracy**) và ước lượng Elo biểu diễn của 2 bên.
  - Đồ thị diễn biến thế trận **Eval Timeline Chart** trực quan.
  - Trình duyệt xem lại từng nước: bấm vào nước đi để chuyển nhanh đến thế cờ đó, vẽ mũi tên nước đã đi kèm mũi tên nét đứt chỉ nước đi tối ưu của máy.
- **Động cơ Stockfish 19.0.1 mới nhất (2 phiên bản chuyển đổi trực tiếp)**:
  - **Stockfish 19 Full WASM (Mặc định):** Mạng nơ-ron **BigNet (`nn-1a298aa575a0.nnue`)**, sức cờ ~3640+ ELO.
  - **Stockfish 19 Lite WASM:** Mạng nơ-ron **SmallNet (`nn-61e7af4bb97d.nnue`)**, siêu nhẹ ~1.85 MB, khởi động tức thì.
- **Tái tạo FEN chuẩn xác 2 lớp**: Kết hợp đọc biên bản nước đi qua `chess.js` (đảm bảo chuẩn quyền nhập thành và bắt tốt qua đường) cùng bộ quét ma trận 8×8 trực tiếp trên DOM.
- **Trực quan hóa trực tiếp trên bàn cờ**:
  - Vẽ tối đa **3 mũi tên biến dẫn đầu (Multi-PV)** phân cấp màu sắc.
  - Vẽ **mũi tên nét đứt màu đỏ** cảnh báo nước phản kích dự kiến của đối phương (`ponder`).
  - **Thanh tỷ lệ thắng (Eval Bar)** chuyển động mượt cạnh bàn cờ.
- **Huấn luyện viên AI đa nhà cung cấp (LLM Coach)**:
  - Giải thích ý đồ chiến thuật, mối đe dọa đối phương và kế hoạch 2–3 nước tiếp theo bằng tiếng Việt.
  - Hỗ trợ: **Google Gemini**, **Ollama Web (`ollama.com`)**, **OpenAI**, **DeepSeek**, **Groq Cloud**, **OpenRouter**, và **Endpoint tùy chỉnh / Ollama nội bộ (`localhost:11434`)**.
  - Tích hợp cầu nối Background Service Worker giúp gọi API ổn định, không bị chặn CORS ngay trên trang cờ.
- **3 chế độ vận hành & 5 phong cách chiến thuật**:
  - Chế độ: **Gợi ý** · **Huấn luyện (Tự tư duy + cảnh báo Blunder)** · **Tự động đi** (quỹ đạo kéo chuột đường cong Bézier tự nhiên).
  - Phong cách: *Đại kiện tướng cân bằng*, *Tấn công chủ động*, *Săn chiếu hết tối đa*, *Phòng thủ kiên cố*, *Người chơi tự nhiên (~1650 ELO)*.
- **Giao diện HUD cô lập bằng Shadow DOM**: Tách biệt hoàn toàn CSS với trang web gốc, hỗ trợ kéo thả, thu gọn thành nhãn nổi, từ điển khai cuộc **ECO**, cẩm nang chiến thuật và 3 bảng màu (*Staunton*, *Obsidian*, *Ivory*).

---

## Phím tắt nhanh

| Phím tắt | Chức năng |
| :--- | :--- |
| `Alt + A` | Bật / tắt nhanh mũi tên nước đi trên bàn cờ |
| `Alt + H` | Ẩn / hiện bảng phân tích nổi (HUD) |
| `Alt + Space` | Thực hiện ngay nước gợi ý tốt nhất khi tới lượt bạn |

---

## Cấu trúc thư mục

```text
novachess-studio/
├── public/
│   ├── manifest.json          # Cấu hình Chrome Extension Manifest V3
│   ├── icons/                 # Biểu tượng tiện ích (16/48/128px)
│   └── engine/                # Nhị phân Stockfish 19 WASM (tự đồng bộ khi build)
├── src/
│   ├── adapters/              # Bộ nhận diện bàn cờ cho Chess.com & Lichess
│   ├── background/            # Service Worker quản lý Offscreen & Proxy CORS cho LLM
│   ├── content/               # Content Script chính trên trang cờ
│   ├── core/                  # Types, Storage, ECO Openings, Chess Analyzer, LLM Coach
│   ├── engine/                # Stockfish 19 UCI Runner & Engine Client
│   ├── offscreen/             # Offscreen Document chạy Web Worker Stockfish WASM
│   ├── popup/                 # Giao diện cài đặt Popup & công cụ chẩn đoán hệ thống
│   └── ui/                    # Shadow DOM HUD, SVG Board Overlay, Human Mover
├── build.mjs                  # Script đóng gói Vite (Popup + Offscreen + SW + Content IIFE)
├── popup.html                 # Giao diện Popup
├── offscreen.html             # Tài liệu Offscreen cho Stockfish Worker
└── package.json
```

---

## Cài đặt & Đóng gói từ mã nguồn

Yêu cầu **Node.js 18+**.

```bash
git clone https://gitlab.com/nguyenquangminhgaylgbt2608/novachess-studio.git
cd novachess-studio
npm install
npm run check
```

Lệnh `npm run check` sẽ tự động:
1. Đồng bộ các tệp **Stockfish 19.0.1 WASM** (`Full` và `Lite`) từ `node_modules/stockfish/bin` vào `public/engine/`.
2. Kiểm tra kiểu tĩnh TypeScript (`tsc --noEmit`).
3. Đóng gói toàn bộ tiện ích sẵn sàng sử dụng ra thư mục **`dist/`**.

---

## Cách nạp vào Chrome / Edge / Brave

1. Mở trình duyệt và truy cập `chrome://extensions` (hoặc `edge://extensions`).
2. Bật **Chế độ dành cho nhà phát triển (Developer mode)** ở góc trên bên phải.
3. Nhấn **Tải tiện ích đã giải nén (Load unpacked)**.
4. Chọn thư mục **`dist`** vừa build.
5. Truy cập [Chess.com](https://www.chess.com) hoặc [Lichess.org](https://lichess.org) để bắt đầu.

---

## Cấu hình Huấn luyện viên AI (Tùy chọn)

Động cơ **Stockfish 19** và bộ phân tích chiến thuật cơ bản hoạt động **100% cục bộ không cần API Key**. Để sử dụng nút **"Giải thích chiến thuật AI"** bằng mô hình ngôn ngữ lớn:

1. Bấm biểu tượng **NovaChess Studio** trên thanh công cụ trình duyệt.
2. Ở mục **Huấn luyện viên AI giải thích thế cờ**, chọn nhà cung cấp mong muốn:
   - **Google Gemini:** Lấy khóa miễn phí tại [aistudio.google.com](https://aistudio.google.com).
   - **Ollama Web (`ollama.com`):** Tạo khóa API đám mây tại [ollama.com/settings/keys](https://ollama.com/settings/keys), sau đó chọn mô hình gợi ý trực tiếp từ danh sách (mặc định `gemma4:31b`, hỗ trợ `deepseek-v4.1-flash`, `gpt-oss:120b`, `glm-5.3`, `kimi-k3`, v.v.).
   - **OpenAI / DeepSeek / Groq / OpenRouter / Ollama nội bộ (`localhost:11434`)**.
3. Dán **Khóa API**, bấm **Kiểm tra khóa** rồi nhấn **Lưu khóa AI**.

---

## Công nghệ sử dụng

- **TypeScript 5** & **Vite 6**
- **Stockfish 19.0.1** (WebAssembly NNUE)
- **chess.js** (Kiểm chứng nước đi, SAN/UCI & FEN)
- **Chrome Extensions Manifest V3** (Offscreen Documents, Service Worker, Shadow DOM)

---

## Lưu ý sử dụng

Dự án được xây dựng phục vụ mục đích học tập, nghiên cứu cờ vua và phân tích ván đấu. Vui lòng tuân thủ chính sách Fair Play của Chess.com và Lichess.org khi tham gia các trận đấu xếp hạng.

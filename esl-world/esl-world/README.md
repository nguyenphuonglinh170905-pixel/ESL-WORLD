# ESL World — hướng dẫn đưa website lên mạng

ESL World là website giao bài tập tiếng Anh dạng trò chơi. Mỗi học sinh có một thế giới pixel riêng (Garden, Dream House, Farm, Business Town). Làm bài thì được token để xây dựng, bỏ bài thì bị trừ token và nhận cảnh báo.

Thầy/cô cần 2 tài khoản miễn phí:
- **Supabase**: nơi lưu dữ liệu và tài khoản đăng nhập.
- **Vercel**: nơi chạy website, cho thầy/cô một đường link như `esl-world.vercel.app`.

Không bắt buộc: một **API key của Claude (Anthropic)** để nhập đề từ Word/PDF bằng AI (xem Bước 3b).

Supabase và Vercel có gói miễn phí, đủ dùng cho vài lớp. Toàn bộ quá trình mất khoảng 30–45 phút.

---

## Bước 1 — Tạo cơ sở dữ liệu trên Supabase

1. Vào https://supabase.com → **Start your project** → đăng nhập bằng GitHub hoặc email.
2. Bấm **New project**:
   - Name: `esl-world`
   - Database Password: bấm Generate và lưu lại.
   - Region: **Southeast Asia (Singapore)**.
   - Bấm **Create new project** và đợi khoảng 2 phút.
3. Ở menu trái, chọn **SQL Editor** → **New query**. Mở file `supabase/schema.sql` trong thư mục này, copy **toàn bộ** nội dung, dán vào ô soạn thảo rồi bấm **Run**. Nếu thấy "Success. No rows returned" là xong. Lệnh này cũng tạo sẵn 5 lớp: **ESL 6-01, ESL 7-01, ESL Stage 6 Tutor, ESL 8-02, ESL Stage 8 Tutor**.
4. Vào **Project Settings** (bánh răng) → **API** (hoặc **API Keys**) và ghi lại 3 thông tin:
   - **Project URL**, ví dụ `https://abcxyz.supabase.co`
   - **anon public** key
   - **service_role** key. Đây là khoá bí mật: tuyệt đối không gửi cho học sinh hay đăng lên mạng.

## Bước 2 — Đưa mã nguồn lên GitHub

1. Vào https://github.com, tạo tài khoản nếu chưa có.
2. Bấm **+** → **New repository** → đặt tên `esl-world` → chọn **Private** → **Create repository**.
3. Trên trang repository vừa tạo, bấm **uploading an existing file**.
4. Giải nén file zip, rồi kéo **tất cả nội dung bên trong** thư mục `esl-world` vào trang upload: các thư mục `app`, `components`, `lib`, `supabase` và các file `package.json`, `jsconfig.json`, `next.config.mjs`, `.gitignore`, `README.md`. Kéo cả các thư mục, không nén lại.
5. Bấm **Commit changes**.

## Bước 3 — Chạy website trên Vercel

1. Vào https://vercel.com → **Sign up** → chọn **Continue with GitHub**.
2. Bấm **Add New… → Project** → chọn repository `esl-world` → **Import**.
3. Mở mục **Environment Variables** và thêm 4 dòng sau:

| Name | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL ở Bước 1 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon public key |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role key |
| `TEACHER_SETUP_CODE` | một mật mã do thầy/cô tự đặt, ví dụ `hoa-esl-2026` |

4. Bấm **Deploy** và đợi khoảng 2 phút. Vercel sẽ cho thầy/cô một đường link, ví dụ `https://esl-world-abc.vercel.app`.
   - Muốn đổi tên link: vào **Settings → Domains**. Có thể sửa thành `ten-ban-chon.vercel.app` hoặc gắn tên miền riêng đã mua, ví dụ `eslworld.edu.vn`.

## Bước 3b (không bắt buộc) — Bật nhập đề bằng AI

Không có bước này, nút **Import from Word / PDF** vẫn chạy: nó đọc được đề đánh số (1. 2. 3.), lựa chọn A–D, chỗ trống `_____`, từ gợi ý trong ngoặc như (BEAUTY), và bảng đáp án "Answer key". Với đề trình bày phức tạp, đề scan hoặc chụp ảnh thành PDF, hãy bật AI:

1. Vào https://console.anthropic.com → đăng ký → **Billing**: nạp một khoản nhỏ và đặt giới hạn chi tiêu.
2. Vào **API Keys** → **Create Key** → copy khoá.
3. Trên Vercel: **Settings → Environment Variables**, thêm `ANTHROPIC_API_KEY` = khoá vừa copy → **Deployments → … → Redeploy**.

Khi đã bật AI, hệ thống tự hiểu mọi dạng bài và tự giải những câu không có đáp án. Những câu AI tự giải được **tô vàng** để thầy/cô kiểm tra lại. Phí tính theo lượng dùng.

## Bước 4 — Tạo tài khoản giáo viên

1. Mở `https://<link-cua-ban>/setup`.
2. Nhập tên, email, mật khẩu (từ 8 ký tự) và mật mã `TEACHER_SETUP_CODE` đã đặt ở Bước 3.
3. Đăng nhập tại `https://<link-cua-ban>/login` bằng email đó.

Nếu có thêm giáo viên khác cùng dạy, gửi cho họ link `/setup` và mật mã để họ tự tạo tài khoản.

## Bước 5 — Bắt đầu dùng

1. Vào **Classes & students** → bấm vào tên lớp (5 lớp đã được tạo sẵn; có thể thêm, đổi tên hoặc xoá lớp).
2. Thêm học sinh vào lớp, mỗi dòng một em theo dạng `Họ tên, tên đăng nhập, mật khẩu`:
   ```
   Emma Nguyen, emma.n, sunflower8
   Minh Tran, minh.t
   Linh Pham
   ```
   Nếu bỏ trống tên đăng nhập hoặc mật khẩu, hệ thống sẽ tự tạo. Bấm **Copy list** để lưu danh sách và phát cho học sinh. **Mật khẩu chỉ hiện một lần.**
3. Vào **Homework** → **+ New homework** → chọn lớp và hạn nộp. Sau đó:
   - Bấm **Import from Word / PDF** → **Choose file**: chọn file .docx, .pdf hoặc .txt, tối đa 3 MB. File .doc cũ cần mở bằng Word rồi "Save as" sang .docx. Hoặc bấm **…or paste text** để dán nội dung đề.
   - Hoặc tự thêm từng câu bằng các nút **+ Multiple choice**, **+ Gap fill**…
   - Câu tô vàng cần kiểm tra: sửa đáp án nếu cần, thay `???` bằng đáp án đúng, rồi bấm **✓ Checked**.
4. Học sinh vào `https://<link-cua-ban>`, đăng nhập bằng tên đăng nhập và mật khẩu, chọn thế giới rồi bắt đầu làm bài.

---

## Luật token (chạy tự động)

| Sự kiện | Token |
|---|---|
| Khởi đầu | +500 |
| Làm đủ tất cả câu và nộp trước hạn | +1.000 (đổi được ở ô Reward của từng bài) |
| Đủ 5 buổi liên tiếp (5, 10, 15…) | +5.000 |
| Không làm hoặc nộp muộn | −1.000, kèm cảnh báo; cỏ dại mọc trên đất |
| Side quest (bài phụ, không bắt buộc) | +300 (tuỳ chỉnh), không bị phạt |
| Bán lại công trình | nhận lại 50% |
| Thu nhập từ công trình | mỗi công trình sinh token mỗi ngày (ví dụ Café +100/ngày, Hotel +300/ngày). Học sinh vào thế giới và bấm **Collect**. Token tích tối đa 3 ngày, nên các em cần vào thường xuyên. **Thu nhập giảm một nửa** khi học sinh có buổi bỏ bài trong 5 buổi gần nhất |
| Nhân vật (Character) | đổi màu da, tóc, áo miễn phí. Phụ kiện mua bằng token: mũ lưỡi trai 400, kính 600, mũ rơm 700, tai nghe 800, ba lô 900, mũ phù thuỷ 2.000, áo choàng 2.500, vương miện 5.000 |

- Hệ thống trừ token khi học sinh mở website hoặc khi giáo viên mở bảng điều khiển sau hạn nộp. Không cần cài thêm gì.
- Bài có câu **Writing**: học sinh chỉ nhận token sau khi giáo viên chấm **Pass** (ở mục *Writing to review*).
- Giáo viên có thể bấm **Pass / Fail / Excuse / Automatic** cho bất kỳ bài nào. Token và chuỗi (streak) sẽ được tính lại ngay. **Excuse** nghĩa là miễn: không trừ token và không làm đứt chuỗi.
- **Tokens / warning**: cộng hoặc trừ token thủ công, hoặc gửi cảnh báo riêng cho một học sinh.
- **Shop**: đổi giá, đổi thu nhập mỗi ngày, hoặc ẩn từng vật phẩm.
- Học sinh không thể tự sửa số token: mọi thay đổi đều đi qua máy chủ.

## Các dạng bài hỗ trợ

| Dạng | Cách nhập |
|---|---|
| Multiple choice | Gõ câu hỏi và các lựa chọn, tích vào đáp án đúng |
| True / False | Gõ câu nhận định, chọn True hoặc False |
| Gap fill / Word formation | `She [goes] to school.` — đáp án đặt trong ngoặc vuông; đáp án thay thế ngăn bằng `|`, ví dụ `[have been|'ve been]`. Ô "Word to transform" dùng cho bài word formation (ví dụ BEAUTY) |
| Error correction | Câu sai + câu đúng (nhiều đáp án ngăn bằng `|`) |
| Sentence transformation | Đề bài + phần mở đầu (nếu có) + đáp án |
| Matching | Các cặp trái → phải; dùng được cho cả Matching headings |
| Reading passage | Đoạn văn đọc hiểu; đặt các câu hỏi ngay bên dưới |
| Listening (audio) | Link `https://` tới file MP3 (xem mục dưới), rồi đặt câu hỏi bên dưới |
| Writing | Đề bài + số từ tối thiểu; giáo viên chấm |

Khi chấm tự động, hệ thống không phân biệt chữ hoa/thường và bỏ qua dấu chấm cuối câu. Học sinh thấy ngay câu nào đúng hoặc sai sau khi nộp, còn đáp án đúng chỉ hiện sau khi hết hạn.

**Lấy link cho file nghe:** trong Supabase vào **Storage** → **New bucket** → đặt tên `audio` → bật **Public** → upload file MP3 → bấm vào file → **Get URL** → dán link đó vào câu hỏi Listening.

## Chạy thử trên máy tính (không bắt buộc)

Cần cài Node.js 18 trở lên. Copy `.env.example` thành `.env.local`, điền các khoá, rồi chạy:
```
npm install
npm run dev
```
Sau đó mở http://localhost:3000.

## Gặp lỗi?

- **"The server is missing its Supabase keys"**: kiểm tra lại 4 biến môi trường trên Vercel, rồi vào **Deployments → … → Redeploy**.
- **Học sinh báo sai mật khẩu**: giáo viên vào **Classes & students → Edit** để đặt mật khẩu mới.
- **Muốn sửa giao diện hoặc luật chơi**: luật token nằm trong `lib/shared.js` (biến `RULES`), danh sách vật phẩm nằm trong bảng `items` trên Supabase.

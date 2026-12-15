# ENGINE: mô hình, thuật toán và trường hợp biên

Engine là logic thuần TypeScript trong `src/engine/`. Không import React. Mọi hàm nhận dữ liệu và trả kết quả, nên test được bằng `node:test`.

## 1. Đơn vị và dữ liệu

- Thời gian trong ngày là số phút từ 00:00, từ 0 đến 1440. Ngày là chuỗi `YYYY-MM-DD` theo giờ địa phương. Tuần bắt đầu thứ Hai.
- Thiết lập `Prefs`: `wake_min` (mặc định 390, tức 06:30), `sleep_min` (1320, tức 22:00), `buffer_pct` (25), `focus_min` (40), `min_block` (20), `max_block` (50), `day_cap_min` (480), `study_days_target` (5), `transition_min` (30), `best_part`, `start_cue`, `track_tab_leaves`, `setup_skipped`.
- Mọi đầu vào thiết lập đi qua `safePrefs` trước khi vào engine. Giá trị NaN, số âm, khoảng bị đảo ngược đều được sửa thành giá trị hợp lệ.
- Lĩnh vực có `kind`: `target` được xếp lịch, `limit` chỉ nhắc khi vượt và không bao giờ được xếp lịch. `weight` từ 1 đến 3 quyết định ai được giữ chỗ khi thiếu thời gian.

## 2. Khoảng trống

- `freeWindows` lấy khoảng từ giờ thức dậy đến giờ học muộn nhất. Trừ từng việc cố định. Với `school`, `class`, `commute`, trừ thêm `transition_min` phút chuẩn bị đằng trước. Bỏ các khoảng ngắn hơn `min_block`.
- `packWindow` chia mỗi khoảng thành các khối dài khoảng `focus_min`, kẹp trong [min_block, max_block]. Giữa các khối có nghỉ: khối từ 40 phút trở lên nghỉ 10 phút, từ 25 phút nghỉ 5 phút, còn lại nghỉ 3 phút.

## 3. Xếp mục tiêu tuần (`planWeek`)

1. Lấy các ngày từ `fromDay` đến hết tuần, bỏ ngày nghỉ.
2. Ngân sách mỗi ngày bằng tổng khoảng trống trừ phần dự phòng, rồi kẹp theo `day_cap_min` trừ phần đã giữ.
3. Nhu cầu của mỗi lĩnh vực bằng mục tiêu trừ phần đã học trong tuần và phần khối đã giữ. Chia cho `yieldFactor` (trung vị 14 ngày, kẹp trong [0.5, 1]) để bù phần chênh giữa kế hoạch và thực tế.
4. Chia nhu cầu thành các khối khoảng `focus_min`. Rải các khối theo phân vị tích lũy của ngân sách ngày, nên khối được trải đều qua tuần thay vì dồn vào một ngày.
5. Đặt khối theo `weight` giảm dần. Cùng `weight` thì luân phiên để không lĩnh vực nào chiếm hết chỗ. Chọn khe theo điểm: đúng `preferred_part` của lĩnh vực (+50), đúng `best_part` của người học (+15 nhân weight), tránh đặt liền kề cùng lĩnh vực (−40), gần độ dài mong muốn.
6. Nhặt phần còn thiếu do lệch kích thước khối bằng cách đặt thêm vào ngày còn nhiều chỗ nhất, tối đa 80 vòng lặp.
7. Kết quả gồm `blocks`, `planned`, `shortfall` (phần không xếp được), `needMin`, `capacityMin`, `slackMin`.

Bất biến đã kiểm bằng 300 kịch bản ngẫu nhiên, mỗi lần chạy có thiết lập nhiễu: không hai khối nào chồng nhau; mọi khối nằm trong giờ học; không đè việc cố định hay thời gian chuẩn bị; không đặt vào ngày nghỉ hay quá khứ; không vượt trần ngày; không xếp cho lĩnh vực `limit` hay lĩnh vực không có mục tiêu; kết quả ổn định khi chạy lại.

## 4. Đánh giá khả thi (`assess`)

Trạng thái: `empty` (chưa có mục tiêu), `done` (đã đủ), `ok`, `tight` (đã dùng trên 90% sức chứa), `over` (còn thiếu). Khi thiếu, câu chữ nói rõ thiếu bao nhiêu và gợi ý: giảm mục tiêu, mở thêm khung giờ, hoặc dùng ngày nghỉ. Không dùng chữ "thất bại".

## 5. Màn Hôm nay (`buildToday`)

- Pha: `active`, `rest` (ngày nghỉ), `closed` (đã xong cho hôm nay).
- Việc chính: khối đang diễn ra trước, rồi khối sắp tới, rồi việc đầu tiên trong danh sách. Khối đã được học tự do (phủ từ 50% trở lên) hoặc đã qua bị bỏ qua.
- Gợi ý trong khối (`suggestForBlock`): lấy việc cùng lĩnh vực, quá hạn trước, sắp đến hạn tiếp theo; ưu tiên theo năng lượng hôm nay; vừa thời lượng khối sau khi hiệu chỉnh; luôn có ít nhất một việc nếu lĩnh vực còn việc.
- Tối đa 3 việc. Phần còn lại hiển thị thành một con số ("còn N việc khác").
- Năng lượng: mệt thì việc ngắn lên trước; tỉnh thì việc ưu tiên cao và dài lên trước.
- Quay lại sau từ 3 ngày vắng: chỉ hiện việc tồn vừa trong ngân sách ngày (20% `day_cap_min`, kẹp 30 đến 90 phút). Phần còn lại được trải qua các ngày sau (`spreadBacklog`), không đổi hạn của việc nào. Không dùng chữ "chuỗi", "trễ", "mất".
- Mốc chuẩn bị cho việc cố định (school hoặc class) gần nhất.
- Bước đầu tiên đã ghi ở phiên trước (trong 3 ngày) được hiện lại.

## 6. Phiên học (Focus)

- Timer tính theo thời gian thật (mốc đầu và mốc tạm dừng), không đếm tick. Lưu localStorage với khóa có phiên bản `lichhoc:v2:timer`. Dữ liệu hỏng thì bỏ qua (`parseStoredTimer`).
- Phiên bị bỏ quên: nếu chạy quá `max(3 × dự định, dự định + 2 giờ)` thì tạm dừng ở mốc dự định cộng 10 phút, và báo người dùng (`reconcileTimer`). Việc này xảy ra khi mở lại tab.
- Rời tab từ 10 giây trở lên: ghi vào `tab_leaves`, không chặn, không trách.
- Kết thúc phiên: kết quả `done`, `partial` hoặc `wandering` (có thể bỏ trống), bước đầu tiên tối đa 200 ký tự, số phút dự định, số lần lạc. Nếu lưu thất bại thì giữ nguyên timer để không mất dữ liệu.
- Khối được đánh dấu đã học khi kết quả là `done`, hoặc khi đã học đủ 80% thời gian dự định.
- Phiên tối đa 24 giờ.

## 7. Thống kê và nhận xét

- `yieldFactor`: trung vị tỷ lệ thời gian thực học trên thời gian dự định, dùng các phiên có dự định từ 10 phút, trong 14 ngày, cần ít nhất 5 mẫu. Dùng trung vị vì phiên bỏ dở làm trung bình lệch.
- `estimateBias`: trung vị tỷ lệ thời gian thực tế trên ước lượng của các việc đã xong. Cần ít nhất 5 việc. Kẹp trong [0.5, 3]. Dùng để hiệu chỉnh ước lượng khi xếp việc vừa phút và khi trải việc tồn.
- `forecast`: khoảng nhanh, có thể, chậm dựa trên phân vị 90, 50, 10 của số phút học mỗi ngày có học (từ 10 phút). Cần ít nhất 3 ngày như vậy. Giới hạn 730 ngày. Nếu quá 365 ngày thì báo riêng.
- `partStats` (khung giờ hợp): chỉ hiện khi có ít nhất 30 phiên đã đánh giá, trải ít nhất 28 ngày, và có ít nhất 2 buổi, mỗi buổi có ít nhất 10 phiên.
- `observations`: tối đa 3 câu, mỗi câu theo một khuôn cố định. Không chẩn đoán, không so sánh người với người.
- `weeklyRhythm`: số ngày học mỗi tuần so với `study_days_target`, trừ ngày nghỉ có chủ đích. Không có khái niệm chuỗi ngày.
- Nhìn lại tuần (`review.ts`): so sánh tuần trước với mục tiêu, gợi ý giữ, giảm 10% hoặc tăng 10% (làm tròn 15 phút). Không tự đổi mục tiêu.

## 8. Trường hợp biên đã xử lý

Thời gian và lịch:
- Giờ kết thúc sớm hơn giờ bắt đầu: hiểu là qua nửa đêm, tách thành hai dòng ở hai ngày liền nhau.
- Giờ kết thúc bằng 00:00: hiểu là 24:00.
- Hai việc cố định chồng nhau: hiển thị thành làn song song, không đè chữ.
- Ngày có giờ mùa hè (23 hoặc 25 giờ): cộng ngày bằng số học theo ngày ISO, có test.
- Thiết lập đảo ngược, quá ngắn, hoặc giá trị NaN: sửa về mặc định qua `safePrefs`.

Mục tiêu:
- Mục tiêu bằng 0 hoặc lĩnh vực `limit`: không xếp lịch.
- Mục tiêu chuyển tiếp sang các tuần sau cho đến khi người dùng đổi.
- Đã học đủ: nhu cầu bằng 0.
- Quá tải: cắt theo `weight`, cắt lĩnh vực ưu tiên thấp trước, báo thiếu cụ thể.
- Nhập mục tiêu sai (âm, không phải số, trên 168 giờ): giữ mục tiêu cũ.

Khối học:
- Khối đã khóa, khối thủ công, khối đã xong: giữ nguyên khi xếp lại.
- Khối bị bỏ qua: không tính vào sức chứa.
- Khối được phủ đủ 50% bởi phiên học tự do: coi là đã học.
- Khối đã qua mà chưa học: làm mờ, không trách.
- Khối đè việc cố định hoặc khối khác: cảnh báo, vẫn cho lưu.
- Khối dài hơn `max_block`: tách. Khối ngắn hơn `min_block`: không tạo.
- Ngày nghỉ bật lên: gỡ các khối tự xếp chưa làm, có nút hoàn tác.

Phiên học:
- Phiên bị bỏ quên: tự dọn, báo người dùng.
- Đóng và mở lại tab: timer phục hồi từ localStorage.
- Lưu phiên thất bại: không mất timer.
- Phiên dưới 10 phút không tính vào nhịp và thống kê.

Hôm nay:
- Không có việc và không có khối: trạng thái trống có hướng dẫn cụ thể.
- Quay lại sau nhiều ngày vắng: trải việc tồn, không dồn.
- Ước lượng sai: hiệu chỉnh bằng `estimateBias` khi có đủ mẫu.

## 9. Cơ sở khoa học và mức tin cậy

Phần này dựa trên các nguồn đã tra cứu trong phiên làm việc. Mức tin cậy được ghi rõ để không đánh giá quá.

- Tự kiểm tra (practice testing) và trải đều việc học (distributed practice): được Dunlosky và cộng sự (2013, Psychological Science in the Public Interest) đánh giá là kỹ thuật có hiệu quả cao. Bằng chứng tốt. Web dùng ở chỗ phiên học có bước "thử nhớ lại" và khối được trải qua nhiều ngày.
- Xen kẽ (interleaving): bằng chứng khá với toán và các nhóm dạng bài tương tự, nhưng kết quả chưa đồng nhất giữa các môn. Web chỉ gợi ý trộn dạng trong buổi, không bắt buộc.
- Pomodoro cố định 25 phút: bằng chứng yếu và không nhất quán. Nghiên cứu gần đây so sánh nghỉ theo lịch và nghỉ tự điều chỉnh cho kết quả khác nhau. Web dùng phiên linh hoạt (5, 15, 25, 40, 50 phút) và để người học tự chọn. Đây vẫn là giả thuyết, nên web ghi kết quả để chính người dùng kiểm.
- Ý định thực hiện (implementation intentions, dạng "khi… thì…"): hiệu ứng vừa theo Gollwitzer và Sheeran (2006, meta-analysis). Có nghiên cứu về ADHD ở trẻ em nhưng mẫu nhỏ. Web dùng `start_cue` ở đây.
- Khó ước lượng thời gian ở người ADHD: có nhiều nghiên cứu về time perception và time reproduction, kết quả không đồng nhất. Web không giả định mà đo thật (`estimateBias`).
- Tự theo dõi (self-monitoring): có bằng chứng về hành vi trong lớp ở trẻ ADHD. Bằng chứng về điểm số còn ít. Web chỉ hiển thị dữ liệu để người học tự nhìn, không đánh giá thay.
- Nhịp sinh học và giờ học: có bằng chứng về lệch nhịp ở thanh thiếu niên, nhưng bằng chứng cho việc chia buổi học theo từng người còn ít. Web học dần từ dữ liệu của chính người học, không giả định.
- Kế hoạch kín 100% thường vỡ: đây là kinh nghiệm thực hành, không phải một nghiên cứu cụ thể. Web giữ mặc định 25% dự phòng.
- Nhịp tuần thay cho chuỗi ngày: hợp lý để giảm áp lực mất chuỗi. Bằng chứng gián tiếp. Riêng phần "không lướt" có một ngoại lệ có chủ ý, xem mục 13.

## 10. Chưa làm

- Tự điều chỉnh độ dài khối theo dữ liệu từng người (thử nhiều mức và chọn mức có kết quả tốt hơn).
- Dự báo số tuần để đạt mục tiêu, không chỉ dự báo ngày.
- Nhắc nhở trên thiết bị (push notification). Cố ý chưa làm: thông báo là một nguồn xao nhãng, và chuỗi không lướt không bao giờ đẩy thông báo.
- Tiện ích trình duyệt để chặn hoặc làm chậm trang lướt trên máy tính. Web không thể can thiệp ứng dụng khác, đây là cách duy nhất để có thêm ma sát trên desktop.
- Giới hạn dữ liệu mỗi người (số dòng tối đa) và chống lạm dụng ở tầng Supabase.

## 11. Lướt vô thức (`engine/drift.ts`, `engine/scrollcopy.ts`)

Web chạy trong trình duyệt nên **không thấy và không chặn được** ứng dụng khác. Vì vậy phần này chỉ tính trên những gì người dùng tự ghi, và làm ba việc: tạo một khoảng dừng có ý thức đúng lúc muốn lướt, giúp nhìn ra mẫu hình, bảo vệ giờ học và giấc ngủ. Không chấm điểm, không so với người khác, không gán nhãn.

**Dữ liệu** (xem `supabase/migrations/20261201000000_schema.sql`): `drift_logs` (từng lần lướt: ngày, phút bắt đầu, số phút, loại, lý do, có đáng không, có hẹn trước không, ghi từ đâu), `drift_days` (số liệu cả ngày lấy từ Screen Time hoặc Digital Wellbeing, nhập tay), `urges` (mỗi lần bấm Khoan đã và kết quả), ba cột mới của `time_entries` (`away_seconds`, `phone_state`, `phone_dnd`).

**Hàm chính** (đều thuần, nhận `today` và `nowMin` từ ngoài):
- `cleanLogs`: bỏ dòng hỏng, ép phút về 1 đến 720 và giờ về 0 đến 1439. Mọi hàm khác đi qua nó nên dữ liệu sai không bao giờ làm engine ném lỗi.
- `dayDrift`, `rangeDrift`: tổng, phần có hẹn và không hẹn, theo loại, theo lý do, phần đã đánh giá, phút lướt muộn (từ 21:00 hoặc trước 05:00).
- `leisureBudget`: quỹ lướt mỗi ngày do người dùng tự đặt. Trạng thái `off`, `ok`, `near` (từ 80%), `over`. Chỉ nhắc, không khóa.
- `riskWindow`: tìm khung 2 giờ có nhiều lần lướt không hẹn trước và lần bấm Khoan đã nhất trong 28 ngày. Cần ít nhất 8 lần trong 5 ngày khác nhau và khung phải chứa từ 35% số lần, nếu không trả null. Khung được vắt qua nửa đêm. Trang Hôm nay dùng nó để nhắc đúng giờ nguy cơ.
- `windDown`: khoảng hạ nhịp trước giờ ngủ (`bed_min`, `wind_down_min`). Trạng thái `off`, `day`, `active`, `night`.
- `alternativesFor`, `pausePrompt`: việc thay thế (ưu tiên việc người dùng tự viết, tối đa 2) và câu hỏi ở Khoan đã. Cả hai xoay vòng theo số lần bấm trong ngày để người dùng không quen mắt rồi bỏ qua.
- `driftInsights`: tối đa 3 nhận xét (đổi so với 7 ngày trước, lý do hay gặp, giờ muộn, phần "không đáng", tỷ lệ dừng lại ở Khoan đã). Mỗi nhận xét có ngưỡng dữ liệu riêng; chưa đủ thì im lặng.
- `groupSessions`, `phoneGroups`, `dndGroups`, `compareGroups`: so các phiên học theo vị trí điện thoại và theo Không làm phiền. Chỉ xét phiên từ 10 phút, và chỉ gọi là đáng tin khi hai nhóm cùng có từ 8 phiên.

**Trang Khoan đã** (`/pause`, nằm ngoài `Layout` để không có thanh điều hướng): chờ `gate_wait_sec` giây (3 đến 30, mặc định 10) với vòng thở nở 4 giây và thu 6 giây (`prefers-reduced-motion` thì đứng yên), một câu hỏi xoay vòng, câu "Khi … thì …" của chính người dùng, rồi 5 lựa chọn: không mở nữa, việc thay thế, mở có hẹn giờ (5, 10, 15 phút), cần dùng thật, vẫn mở. Lối thoát luôn có ở mọi bước. Không bao giờ khóa cứng.
- Tham số `?app=TikTok&from=shortcut` dùng cho tự động hóa của điện thoại. iOS chạy lại tự động hóa mỗi lần mở ứng dụng, nên khi chọn tiếp tục, trang lưu một mốc "cho qua" trong `localStorage` (số phút đã hẹn, hoặc 5 phút với "cần dùng thật" và "vẫn mở") và lần tới hiện ngay màn cho qua thay vì bắt chờ lại.
- Web không đặt được hẹn giờ của điện thoại. Màn "đã hẹn" nói rõ điều này và bảo người dùng tự đặt hẹn giờ.
- **Chưa thử trên thiết bị thật**: cách dẫn từ Phím tắt iOS và app tự động hóa Android viết theo tài liệu chung, cần người dùng thử.

**Trường hợp biên**: số phút NaN hoặc âm, ngày sai định dạng, ngày tương lai, `at_min` ngoài khoảng, nguồn lạ, danh sách rỗng, thiết lập giờ ngủ hỏng. Đều có test trong `engine/scroll.test.ts`.

## 12. Thử nghiệm bản thân (`engine/experiments.ts`)

Bằng chứng chung về từng mẹo rất khác nhau (mục 9), nên web không khẳng định mẹo nào đúng. Người dùng đổi **một** thứ trong 7 ngày, web so với 7 ngày ngay trước đó.
- Bốn chỉ số: `unplanned_min` (phút lướt không hẹn, theo ngày, từ nhật ký), `device_min` (số điện thoại báo, theo ngày), `wander_per_hour` (số lần bấm "Mình vừa lạc" mỗi giờ học), `done_rate` (tỷ lệ phiên tự đánh giá là Xong). Ba chỉ số đầu càng thấp càng tốt.
- Ngưỡng dữ liệu: chỉ số theo ngày cần từ 5 ngày có số liệu ở mỗi giai đoạn (ngày "có số liệu" là ngày có phiên học, lần ghi lướt, lần bấm Khoan đã, số liệu điện thoại hoặc đã khép ngày). Chỉ số theo phiên cần từ 6 phiên (từ 10 phút) và 2 giờ học. Thiếu thì nói rõ thiếu bên nào, bao nhiêu.
- Kết luận: "tốt hơn" khi giảm từ 20% **và** đủ lớn về giá trị tuyệt đối (10 phút mỗi ngày, hoặc 0,5 lần lạc mỗi giờ); `done_rate` cần chênh từ 10 điểm. Dùng trung vị cho chỉ số theo ngày để một ngày bất thường không làm lệch. Luôn gọi là "dấu hiệu", luôn kèm lời nhắc kết quả tạm thời, chỉ vài ngày, và cảnh báo khi hai giai đoạn có tỷ lệ ngày cuối tuần chênh từ 25 điểm.
- `planExperimentStart`: nếu 7 ngày vừa qua chưa đủ số liệu đối chiếu thì hẹn ngày bắt đầu thay đổi muộn hơn, người dùng cứ dùng bình thường và ghi lại trong lúc chờ.
- Mỗi người chỉ có một thử nghiệm đang chạy (chỉ mục duy nhất trong DB), để hai thay đổi không bị trộn.
- Hạn chế đã biết: dựa trên số người dùng tự ghi, nên ai ngừng ghi sẽ trông như "tốt hơn". Vì thế chỉ tính những ngày có dùng web, và `device_min` (số do điện thoại báo) là thước đo khách quan nhất.

## 13. Chuỗi không lướt (`engine/streak.ts`)

**Đây là ngoại lệ có chủ ý** so với nguyên tắc "không dùng chuỗi" ban đầu, theo yêu cầu của chủ sản phẩm. Chuỗi mặc định (không do người dùng tự nhập): *không lướt mạng xã hội và video ngắn (Facebook, TikTok, Reels, Shorts…), càng lâu càng tốt*. Nó đếm thời gian từ lúc người dùng bấm bắt đầu hoặc từ lần lỡ gần nhất. Lỡ thì người dùng phải vào web, thừa nhận và đặt về 0.
- Lưu trong `user_settings.prefs`: `streak_on`, `streak_since`, `streak_best_sec` (kỷ lục), `streak_total_sec` (tổng các chuỗi đã kết thúc). Không cần bảng riêng.
- **Giảm hại** (vì đặt về 0 có thể gây "đằng nào cũng hỏng rồi", gọi là abstinence violation effect): đặt lại **không xóa** kỷ lục và tổng thời gian; lời sau khi lỡ ngắn và trung tính, nói rõ những gì vẫn còn; đặt lại là một chạm, chuỗi mới bắt đầu ngay; không thông báo đẩy; không so với ai; tắt được ở Cài đặt (tắt rồi bật lại vẫn giữ kỷ lục).
- Chuỗi dựa vào sự thành thật của người dùng, web không tự biết ai lướt. Câu này được ghi thẳng trong giao diện.
- Khoan đã dùng chuỗi đúng lúc cần: hiện "Bạn đang có X không lướt" ở bước chờ và khi chọn không mở; khi chọn "mở có hẹn giờ" hoặc "vẫn mở" thì nhắc rằng lần lướt có hẹn cũng tính, kèm nút thừa nhận. Ai muốn giảm lướt từ từ thay vì kiêng hẳn nên tắt chuỗi và dùng quỹ lướt.
- `streakView` không bao giờ cho số âm (đồng hồ máy lệch về tương lai thì coi như vừa bắt đầu). Có test.
- Bằng chứng: không có nghiên cứu nào tôi tìm thấy cho thấy chuỗi kiêng lướt giúp giảm lướt về lâu dài. Phần giảm hại dựa trên nghiên cứu về lỡ và tái nghiện (Marlatt và Gordon, 1985) và về tự thương mình sau khi lỡ. Hãy coi chuỗi là giả thuyết, và dùng thử nghiệm bản thân (mục 12) để kiểm.

## 14. Hồ sơ người dùng và onboarding (`lib/profiles.ts`, `features/onboarding/SetupPage.tsx`)

Web được viết ban đầu cho đúng một người nên có năm lĩnh vực cố định. Nay là nhiều người dùng, mỗi người một khác, nên **không còn danh sách lĩnh vực, giờ giấc hay kiểu lịch cố định nào đóng đinh**.
- Bốn bước: *Bạn là ai* (chọn hồ sơ rồi chọn lĩnh vực, thêm lĩnh vực riêng), *Lịch cố định*, *Mục tiêu*, *Bớt lướt*.
- Hồ sơ: học sinh, sinh viên, người đi làm, tự học hoặc làm tự do, tự thiết lập (danh sách trống). Hồ sơ chỉ đặt điểm xuất phát: gợi ý lĩnh vực, giờ thức, giờ học muộn nhất, thời gian chuẩn bị, và kiểu lịch cố định (`shifts` học theo buổi từng ngày, `work` một khung giờ làm cho các ngày chọn, `none` thêm sau ở mục Tuần). Mọi thứ đều sửa được.
- Loại lịch cố định mới `work` (đi làm): được chừa thời gian chuẩn bị và đi lại như `school` và `class`, và có mốc "còn bao lâu đến giờ chuẩn bị" ở trang Hôm nay.
- Bước *Bớt lướt*: chọn thứ hay kéo mình đi (sinh ra câu "Khi … thì …" gợi ý), giờ đi ngủ, quỹ lướt, và có bắt đầu chuỗi không lướt ngay không. Bỏ qua được.
- Hàm thuần `schoolRows`, `workRows`, `urgePlanFor` nằm trong `lib/profiles.ts` và có test (`lib/profiles.test.ts`).

## 15. Cơ sở khoa học cho phần chống lướt vô thức và mức tin cậy

Tra cứu trong phiên 3. Nhiều nguồn dưới đây là bản tóm tắt thứ cấp, **hãy kiểm lại bản gốc trước khi trích dẫn công khai**.
- **Ma sát có ý thức trước khi mở ứng dụng** (Grüning và cộng sự, 2023, PNAS, ứng dụng one sec): thử nghiệm ngoài đời thật 280 người trong 6 tuần, khoảng chờ ngắn kèm câu hỏi làm số lần mở ứng dụng mục tiêu giảm. Một nghiên cứu khác (Haliburton và cộng sự, CHI 2024, khoảng 1.000 người, quan sát) cũng thấy ma sát có hiệu quả và ghi nhận mức dùng có thể tăng lại nhanh khi tạm ngưng. Bằng chứng khá nhưng cho một ứng dụng khác; trang Khoan đã của web chưa được kiểm chứng riêng.
- **Chỉ tự theo dõi thì không đổi hành vi** (Zimmermann và Sobolev, 2023, thử nghiệm đối chứng 112 người): đổi thiết kế (đen trắng) giảm thời gian dùng ngay, đặt giới hạn thời gian giảm ít và chậm hơn, và giảm thời gian dùng không cải thiện ngay sức khỏe tinh thần hay điểm số. Hệ quả cho web: nhật ký lướt không được chỉ là bảng số; nó phải dẫn tới hành động (Khoan đã, thử nghiệm, hạ nhịp). Web không hứa giảm lướt sẽ tăng điểm.
- **Gom thông báo 3 lần mỗi ngày** (Fitz và cộng sự, 2019, thử nghiệm ngẫu nhiên 237 người): tập trung và chủ động hơn; gom mỗi giờ ít lợi ích; tắt hẳn làm lo bỏ sót và lo âu tăng. Vì vậy web khuyên gom, không khuyên tắt hết.
- **"Chỉ cần điện thoại nằm trên bàn là giảm trí nhớ làm việc"** (Ward và cộng sự, 2017): nhiều lần lặp lại thí nghiệm và các phân tích tổng hợp gần đây không thấy tác động rõ. Web xếp vào bằng chứng lẫn lộn và để người dùng tự thử (`phone_state`).
- **Đen trắng**: giảm vài chục phút dùng mỗi ngày trong nhiều thử nghiệm nhưng số lần mở khóa không đổi, và nhiều người khó giữ lâu. Bằng chứng vừa.
- **"Brain rot" và video ngắn**: phân tích tổng hợp công bố 2025 (khoảng 71 nghiên cứu, gần 100.000 người) chỉ thấy liên hệ tương quan giữa dùng video ngắn và chú ý, kiểm soát hành vi kém hơn; phần nhận thức dựa trên ít nghiên cứu hơn, và liên hệ mạnh hơn với kiểu dùng cuốn vào, khó dừng so với tổng số giờ. Không chứng minh nhân quả. Vì vậy web đo **lướt không chủ đích và cảm giác "không đáng"** chứ không chỉ số phút, và không dùng lời hù dọa.
- **Viết việc cho ngày mai trước khi ngủ** (Scullin và cộng sự, 2018): thí nghiệm phòng ngủ với 57 người trẻ, viết danh sách vài phút giúp ngủ nhanh hơn khoảng 9 phút. Mẫu nhỏ, chi phí thấp.
- **Lỡ lướt và tự thương mình** (Marlatt và Gordon, 1985; nhiều nghiên cứu sau): coi một lần lỡ là thất bại hoàn toàn dễ biến lỡ thành tái phạm; đối xử tử tế với bản thân sau khi lỡ giúp quay lại nhanh hơn. Đây là cơ sở cho phần giảm hại của chuỗi không lướt (mục 13). Bằng chứng ở lĩnh vực này chủ yếu từ thuốc lá, rượu và ăn uống, chưa kiểm cho lướt mạng.
- Không dùng khái niệm "dopamine detox": không có bằng chứng.


## Cập nhật: giờ sinh hoạt, xếp theo việc, lịch trình trong ngày

**Vì sao đổi.** Học sinh phản hồi rằng web "tính cả giờ ăn cơm, giờ dậy vệ sinh" vào giờ học, chỉ báo "thiếu X giờ" mà không cho thấy một ngày trông thế nào. Nguyên nhân: engine coi mọi khoảng hở ngoài lịch cố định là giờ học, và chỉ xếp theo mục tiêu giờ của từng môn, không xếp theo từng việc.

### Giờ sinh hoạt (`routine.ts`, `kinds.ts`)
`routineBlocks(việcCốĐịnhTrongNgày, prefs)` suy ra các khoảng không bao giờ được xếp học, không lưu vào DB:
- **Dậy** (`morning_min`, mặc định 40): từ `wake_min`. Nếu đã phải đi học sớm thì thời gian chuẩn bị trước buổi học đã bao gồm việc này nên không hiện khối riêng.
- **Ăn trưa**: nếu hai buổi chính (school, class, work) cách nhau không quá 150 phút và nằm trong khoảng 10:00 đến 15:00 thì toàn bộ khoảng nghỉ giữa chúng (trừ thời gian chuẩn bị của buổi sau) là giờ ăn trưa. Không có khoảng nghỉ như vậy thì chừa `lunch_len_min` (60) gần `lunch_start_min` (11:30), trong 10:30 đến 14:30: thử đẩy về sau trước, không được thì lùi về trước. Đã ghi bữa ăn (kind `meal`) vào lịch cố định thì không chừa thêm.
- **Về nhà nghỉ** (`after_min`, 30): ngay sau buổi chính kết thúc muộn nhất trong ngày.
- **Ăn tối** (`dinner_len_min` 60, gần `dinner_start_min` 18:00, trong 17:00 đến 21:30), tránh đè các khoảng trên.
- Đặt số phút bằng 0 thì tắt phần đó. Khoảng 22:00 đến giờ đi ngủ (`sleep_min` đến `bed_min`) là hạ nhịp.

`studyWindows` = `freeWindows` trừ giờ sinh hoạt và các khoảng bận bổ sung (khối đã giữ, kèm giờ nghỉ sau khối). `freeWindows` giữ nguyên nghĩa cũ (chỉ trừ việc cố định kèm chuẩn bị) và vẫn dùng để cảnh báo xung đột.

### Sức chứa từng ngày (`capacity.ts`)
`buildDays` dựng cho từng ngày không nghỉ: các khe học (`packWindow`), tổng phút khe, phần đã giữ, và ngân sách = min(75% khe, trần ngày trừ phần đã giữ). Dùng chung cho xếp theo việc và xếp theo mục tiêu tuần, nên hai bên luôn thấy cùng một sức chứa.

### Xếp theo việc (`taskplan.ts`)
`planTasks` xếp từng việc vào đúng giờ:
1. Chỉ xét việc chưa xong, thuộc lĩnh vực `target`, có hạn trong tầm nhìn (mặc định 14 ngày) hoặc đã quá hạn. Phần cần xếp = ước lượng (nhân hệ số thực tế nếu có) trừ thời gian đã học cho việc, trừ phần đã có khối giữ nguyên, làm tròn lên 5 phút.
2. Thứ tự: quá hạn trước, rồi hạn gần nhất, rồi ưu tiên, rồi trọng số lĩnh vực, rồi ngày tạo. Việc quá hạn được dồn vào hôm nay và ngày mai.
3. Ba lượt cho mỗi việc: rải đều tới hạn (mỗi ngày tối thiểu một lượt `focus_min`) trong ngân sách; lấp tiếp trong ngân sách; cuối cùng mới dùng phần dự phòng, vẫn không vượt trần ngày. Không đủ chỗ trước hạn thì ghi vào `risks` (kèm số phút thiếu), không nhồi vào ngày nghỉ hay ngoài giờ.
4. Việc không hạn hoặc hạn xa chỉ được xếp khi người dùng chưa đặt mục tiêu giờ nào (`fillPerDayMin`, 90 phút mỗi ngày, 7 ngày tới), để lịch không trống trơn. Khi đã có mục tiêu giờ thì các việc này chỉ được gắn nhãn lên khối của lĩnh vực.

### Xếp hoàn chỉnh (`schedule.ts`)
`planSchedule` = `planTasks` rồi `planWeek` (các khối việc trong tuần được coi như đã giữ chỗ, nên được tính vào mục tiêu của lĩnh vực và không bị tính hai lần), rồi gắn việc cụ thể cho các khối lĩnh vực còn trống nhãn. Kết quả có thêm `taskRisks`, `taskMin`, `usedReserve`. `PlanResult.goalLeftMin` là mục tiêu còn lại theo số thật; `needMin` vẫn là số phút khe (đã chia hệ số thực tế). Lời giải thích dùng số thật: cần = xếp được + thiếu.

### Lịch trình trong ngày (`itinerary.ts`)
`buildItinerary` ghép việc cố định, thời gian chuẩn bị, giờ sinh hoạt, khối học (kèm tên việc) và các khoảng trống từ 15 phút (khoảng không quá 30 phút nằm giữa hai khối học gọi là nghỉ giải lao) thành một danh sách theo giờ, kèm trạng thái đã qua, đang diễn ra, sắp tới, đã học. Trang Hôm nay hiển thị danh sách này; lưới Tuần vẽ giờ sinh hoạt bằng nền sọc nhạt.

### Thiết lập mới trong `Prefs`
`morning_min`, `after_min`, `lunch_start_min`, `lunch_len_min`, `dinner_start_min`, `dinner_len_min`, `auto_plan`. Chỉnh ở Cài đặt, mục Giờ sinh hoạt. `auto_plan` bật thì web tự xếp lại khi dữ liệu đổi hoặc có khối quá giờ mà chưa làm (xem mục "Lịch tự điều chỉnh" bên dưới).

### Điều kiện bất biến được kiểm (`schedule.test.ts`, 150 kịch bản ngẫu nhiên)
Không khối nào nằm ngoài khung học thật (không đè việc cố định, chuẩn bị, giờ sinh hoạt); không chồng chéo; không ngày nghỉ, không trước hôm nay hay trước giờ hiện tại; mỗi ngày không vượt trần; khối trỏ tới việc phải tồn tại, chưa xong và cùng lĩnh vực; sổ sách từng việc khớp (đã xếp + còn thiếu = cần, sai lệch dưới 5 phút); kết quả ổn định khi chạy lại.

## Cập nhật: lịch tự điều chỉnh theo thực tế (`missed.ts`, `autoplan.ts`, `features/today/useAutoPlan.ts`)

**Mục đích.** Lịch luôn linh hoạt: bận và không đạt chỉ tiêu thì các ngày sau xếp lại, việc ưu tiên cao xếp trước.

**Khi nào xếp lại.** Hook `useAutoPlan` chạy trong `Layout` nên có tác dụng ở mọi trang (trước đây chỉ ở trang Hôm nay). Sau 900 ms gom thay đổi, `decideAutoPlan` (hàm thuần, có test) trả lời có cần xếp lại không:
- Dấu vân tay `planSignature` đổi: việc chưa xong (hạn, ước lượng, ưu tiên, lĩnh vực), mục tiêu tuần, lĩnh vực, lịch cố định, ngày nghỉ, giờ sinh hoạt, ngày hôm nay. Dấu KHÔNG gồm các khối đã xếp; nếu gồm, mỗi lần xếp sẽ đổi dấu và gọi lần tiếp theo mãi.
- Có khối tự xếp, chưa khóa, còn `planned` đã qua giờ kết thúc: lần xếp xóa các khối đó rồi xếp lại phần chưa làm vào khung còn lại.
- Có khối quá giờ mà engine không được xóa (người dùng thêm, đã khóa): chỉ gây MỘT lần xếp lại cho mỗi tập khối như vậy, vì tập khối được ghi vào dấu đã lưu (`dấu|id1,id2`). Bản trước coi mọi khối quá giờ là điều kiện luôn đúng nên xếp lại liên tục.
- Lớp bảo vệ thứ hai trong hook: cùng một dấu không được xếp lại quá một lần mỗi phút; lưu lỗi thì chờ 30 giây rồi tự thử lại.
- Không xếp khi chưa tải xong dữ liệu thật (`synced`): bản chụp cũ trong trình duyệt có thể làm ghi đè lịch mới hơn trên máy chủ.

**Khối quá giờ mà chưa làm.** Điều kiện `isMissed`: còn `planned`, nằm hôm nay, `end_min <= bây giờ`, không phải khối đang chạy timer. `planSchedule` gọi `discountMissed`: khối như vậy (nếu được giữ lại vì do người dùng thêm hoặc đã khóa) coi như `skipped` khi tính: không phủ mục tiêu lĩnh vực, không phủ việc, không ăn vào trần giờ học của ngày. Nhờ vậy phần chưa làm được xếp bù. Dữ liệu đã lưu không bị đổi.

**Một điều kiện thay được dùng chung.** `isAutoReplaceable` (tự xếp, chưa khóa, `planned`, trong `[fromDay, planHorizonEnd]`, không phải khối đang chạy) được dùng cho bản xem trước, `replacePlan` và quyết định xếp lại; trước đây ba nơi tự viết lại, dễ lệch nhau.

**Thời gian trôi.** `usePlanPreview` tính lại mỗi phút (khi tuần đang xem là tuần hiện tại), vì kết quả phụ thuộc giờ hiện tại. `planSchedule` mất khoảng 1,3 ms với 40 việc, nên không cần Web Worker.

**Đã kiểm (`autoplan.test.ts`, 17 kịch bản).** Mỗi test (b) đã được kiểm bằng cách tắt `discountMissed` để chắc nó thật sự thất bại khi lỗi quay lại; test vòng lặp (d) cũng vậy khi coi mọi khối quá giờ là thay được.

## Cập nhật: tăng tốc (`data/snapshot.ts`, `lib/optimistic.ts`, `DataProvider`)
- Bản chụp dữ liệu trong `localStorage` (`lichhoc:snap:<userId>`, tối đa 14 ngày, xóa khi đăng xuất) hiện ngay khi mở; dữ liệu thật tải ngầm rồi thay thế. Cờ `synced` cho biết dữ liệu thật đã về.
- Tải ngầm lỗi mạng: giữ nguyên dữ liệu đang hiện, chỉ báo nhẹ (không quá một lần mỗi phút), không bật màn hình lỗi.
- Cập nhật lạc quan cho: tạo, sửa, xóa việc; thêm, sửa, xóa khối học; `replacePlan`; trạng thái ngày; ý nghĩ; lần lướt; số liệu điện thoại; mốc đếm ngược; thiết lập. Hàng mới dùng id sinh ở trình duyệt (`newId`), gửi lên máy chủ cùng id nên không phải đổi id sau. Máy chủ báo lỗi thì hoàn lại đúng như cũ. Dùng upsert thay vì map để lần tải ngầm xóa mất hàng tạm không làm mất kết quả thật.

## Cập nhật: Trại cai nghiện (`engine/detoxCatalog.ts`, `engine/detox.ts`, `features/detox/*`)

**Việc nó làm.** Chương trình 4 cấp để bớt lướt vô thức, thay trang Dọn môi trường làm mục chính trong menu. Trang Dọn môi trường vẫn còn ở `/environment` làm thư viện hướng dẫn iPhone và Android và thử nghiệm 14 ngày; mỗi nhiệm vụ có nút "Cách làm chi tiết" trỏ tới `/environment#<mã>` (trang đã tự cuộn và mở sẵn phần Cách làm).

**Dữ liệu.** Hai bảng mới trong `supabase/migrations/20261204000000_detox.sql` (CHƯA áp vào Supabase, cần người dùng cho phép): `detox_programs` (một dòng mỗi người: mức hỗ trợ, cấp, ngày vào cấp, ngày bắt đầu, baseline) và `detox_days` (một dòng mỗi ngày: mã nhiệm vụ đã tích, mức thèm 1 đến 5). Chưa có bảng thì trang hiện hướng dẫn chạy migration, phần còn lại của web không ảnh hưởng. Dùng lại các bảng có sẵn: `drift_days` (số phút, baseline) và `urges` (nút Khoan đã tự tính một nhiệm vụ).

**Cấp và nhiệm vụ** (13 nhiệm vụ, mỗi cái có nhãn bằng chứng, giới hạn và nguồn bấm được; xem `TASKS`):
- Cấp 1 Dọn nhẹ: tắt thông báo app lướt và gom phần còn lại 3 lần mỗi ngày; sạc ngoài phòng ngủ; Khoan đã (tự tính); kế hoạch "nếu … thì …".
- Cấp 2 Thêm ma sát: đen trắng; dời app khỏi màn hình chính; cổng chờ; bỏ streak.
- Cấp 3 Cắt nguồn chính: gỡ hoặc ẩn video ngắn; xem trọn một video; giảm 10 đến 20% mỗi tuần.
- Cấp 4 Nghỉ hẳn: ghi sẵn việc thay thế; nghỉ Facebook, Instagram, TikTok 7 ngày. Luôn nhắc người lớn đồng hành (dưới 16 tuổi).
- Bốn nhãn theo yêu cầu: Mạnh (2 nhiệm vụ), Vừa (4), Gián tiếp (3), Chưa rõ (4). Nhiều nhãn thấp là cố ý: nghiên cứu thật sự chưa chắc, và `bed_charge` được xếp "Gián tiếp" vì cả 20 nghiên cứu của Carter 2016 đều cắt ngang. Giữ nguyên Zalo, Messenger, YouTube xem video dài; có test chặn nhiệm vụ nào gỡ hay nghỉ hẳn chúng.
- ĐÃ BỎ khỏi bản nháp: "chặn internet di động 14 ngày" (Castelo 2025), vì nó chặn luôn Zalo và Messenger trên điện thoại, trái yêu cầu giữ app nhắn tin. Bằng chứng của nó chỉ dùng để giải thích vì sao đi từng bước (chỉ 25,5% người giữ nổi việc chặn).

**Mức hỗ trợ** (`assessTier`). Lấy mức CAO HƠN của hai tín hiệu: trung vị `drift_days.minutes` của 14 ngày trước hôm nay (cần ít nhất 5 ngày; mốc tạm 180 và 300 phút) và điểm 5 câu tự đánh giá (0 đến 15; mốc 5 và 10). Mốc phút là mốc để chọn điểm xuất phát, không phải ngưỡng chẩn đoán: 300 phút tham chiếu mức trung bình khoảng 314 phút của mẫu Castelo 2025, và Ebster 2026 dùng khoảng 4 giờ mỗi ngày cho "dùng nặng". Chọn mức cao hơn vì sai về phía thận trọng chỉ làm chương trình chậm hơn, còn sai ngược lại dễ làm người ta bỏ cuộc.
- Khác bản nháp trong handoff: mọi mức đều BẮT ĐẦU Ở CẤP 1. Mức quyết định tốc độ và trần cấp (`TIERS`): nhẹ tối thiểu 5 ngày mỗi cấp, trần cấp 2; vừa 7 ngày, trần cấp 3; nhiều 7 ngày, trần cấp 4 và chỉ bắt buộc 2 việc đầu mỗi cấp. Lý do: bằng chứng cho thấy người ta khó giữ thay đổi mạnh ngay từ đầu (95% không giữ nổi mốc 30 hoặc 60 phút; 25,5% giữ nổi việc chặn hẳn).
- KHÔNG dùng thang BSMAS hay SAS-SV như bản nháp gợi ý. Chưa lấy được bài gốc để xác minh điểm cắt và điều kiện sử dụng, và bản dịch tiếng Việt tự soạn sẽ không còn được kiểm định. Thay bằng 5 câu định hướng tự soạn (`SELF_QUESTIONS`), ghi rõ không phải thang chẩn đoán. Muốn thêm SAS-SV (Kwon 2013, PLOS ONE, truy cập mở) thì phải đọc bài gốc và tìm bản tiếng Việt đã kiểm định.

**Xét cấp** (`evaluateProgram`, chỉ ĐỀ XUẤT; đổi cấp luôn do người dùng bấm):
- Ngày đạt: mọi việc bắt buộc của cấp đã xong. Việc `setup` tính từ ngày tích đầu tiên (kể từ khi bắt đầu chương trình), việc `daily` phải tích đúng ngày, việc tự động lấy từ `urges`.
- Lên cấp: ít nhất 7 ngày ở cấp (5 với mức nhẹ), ít nhất 5 ngày đạt trong 7 ngày gần nhất, và trung vị số phút của 7 ngày đã qua giảm từ 20% so với baseline. So sánh bằng số nguyên vì `1 - 240/300` ra 0,19999999999999996 trong số thực (lỗi này đã bắt được bằng test). Hôm nay chỉ tính khi đã đạt.
- Lùi nhẹ: hôm nay và hôm qua, hoặc hôm qua và hôm kia, đều từ 150% baseline, và nằm trong cấp hiện tại. Cấp 1 không lùi. Lời lẽ không phán xét; có test quét từ cấm.
- Thiếu số liệu thì hỏi thêm số phút (`need_data`), không chặn người dùng: luôn có nút đổi cấp thủ công, cấp vượt trần của mức thì web hỏi lại.
- Chưa có baseline thì lấy trung vị 7 ngày đầu của chương trình khi đã đủ 5 ngày.
- Check-in mức thèm 1 đến 5 chỉ để tự quan sát; nó chỉ ảnh hưởng việc hiện khối "Cần hỗ trợ" nổi bật (mức nhiều, hoặc 3 lần gần nhất đều từ 4 trở lên).

**Nguồn đã xác minh** (đọc tóm tắt gốc hoặc trang của tạp chí trong tháng 12/2026; chỗ nào chỉ đọc được qua bài tường thuật thì ghi ở `finding`): Lambert 2022, Allcott 2020, Nguyen 2025 (số liệu r từ tóm tắt APA; phần so sánh thời lượng với kiểu dùng khó kiềm chế lấy từ bài tường thuật vì toàn văn chặn truy cập tự động), Grüning 2023 (one sec), Carter 2016, Lally 2010, Kushlev 2016, Stothart 2015, Fitz 2019, Gollwitzer & Sheeran 2006, Zimmermann & Sobolev 2023, van Essen 2023, Tam & Inzlicht 2024, Hunt 2018, Bradley 2026, Plackett 2023, Castelo 2025, Ebster 2026, Cleveland Clinic, Harvard Health. Số 111 là Tổng đài quốc gia bảo vệ trẻ em (miễn phí, 24/7); web mô tả nó là đường dây về trẻ em nói chung, không phải đường dây khủng hoảng tâm thần.

**Phát hiện cần biết.** Hunt 2018 (giới hạn 30 phút) là nghiên cứu hay được trích nhất, nhưng bốn thí nghiệm năm 2026 (Bradley, 873 người) không lặp lại được, và các tác giả gợi ý giảm theo tỷ lệ 10 đến 20%. Vì vậy nhiệm vụ giảm thời gian dùng mốc tương đối, nhãn "Chưa rõ", và mục `time_limit` ở Dọn môi trường được hạ từ "vừa" xuống "lẫn lộn". Mục `gate` được sửa: điều hiệu quả trong nghiên cứu one sec là khoảng chờ kèm lựa chọn bỏ qua ngay, còn lời nhắc bắt suy nghĩ đứng riêng thì không thấy tác dụng (trước đó ghi nhầm là câu hỏi "mở để làm gì" có tác dụng).

**Kiểm.** `detox.test.ts` 33 test: catalog (mọi nhiệm vụ có nhãn, giới hạn, nguồn https; không "chưa được kiểm chứng", không "nghiện"), an toàn (không gỡ hay chặn app nhắn tin hoặc YouTube xem video dài), phân mức, ngày đạt, lên và lùi cấp, trần theo mức, dải 7 ngày. Giao diện đã chạy thử trong jsdom với dữ liệu giả (`app/smoke`, 32 kiểm tra): bắt đầu, tích và bỏ tích, check-in, đổi cấp, dừng, lỗi lưu thì hoàn lại, bảng chưa tồn tại. Chưa xem trên trình duyệt thật.

## Cập nhật v8: khối được học tự do phủ đủ, thẻ Trại cai nghiện ở trang Hôm nay

**Lỗi đã sửa.** Giao diện coi khối là đã học nếu `coveredMinutes` đạt `COVER_RATIO` (nửa thời lượng), nhưng DB chỉ đổi `status` thành `done` khi phiên bắt đầu TỪ khối đó. Khối học tự do vẫn `planned` nên bị tính là khối bỏ sót và bị `deleteAutoPlanBlocks` xóa khi xếp lại (số phút không mất vì nằm ở `time_entries`). Nay `settleCovered(plan, entries, today)` (engine/missed.ts) đổi các khối đó thành `done` trong bản dùng để tính (`usePlanPreview`, `useAutoPlan`) và `replacePlan` lưu `done` vào DB trước khi xóa. Có 3 test trong `autoplan.test.ts`.

**Thẻ ở trang Hôm nay.** `DetoxSlot` (nhẹ, trong gói chính) tải `DetoxTodayCard` khi cần. Bảng chưa có hoặc lỗi mạng thì không hiện gì, không làm phiền trang chính. Dữ liệu lấy bằng `useDetox`, có bản chụp trong máy nên không bị giật.


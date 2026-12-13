import { EVIDENCE_LABEL, EVIDENCE_MEANING, TIER_MINUTES } from '../../engine/detoxCatalog';
import type { Evidence } from '../../engine/detoxCatalog';
import { SourceList } from './TaskCard';

const ORDER: Evidence[] = ['strong', 'medium', 'indirect', 'unclear'];

/** Chương trình dựa trên gì, vì sao đi từng bước, và điều còn tranh cãi. Mọi con số đều có nguồn ở dưới. */
export function AboutBox() {
  return (
    <details className="dtx-about">
      <summary>Chương trình này dựa trên gì?</summary>
      <div className="dtx-why-body">
        <p>
          <b>Đây không phải "xả dopamine".</b> Cơ thể cần dopamine để vận động, ngủ và có động lực, nên không có chuyện làm sạch nó. Ý tưởng gốc là một kỹ thuật
          dựa trên liệu pháp nhận thức hành vi: nhận ra thứ kích hoạt hành vi bốc đồng, rồi đổi môi trường và thói quen để bớt tự động. Tên "Trại cai nghiện"
          ở đây chỉ là cách gọi cho chương trình nghỉ kỹ thuật số có chủ đích, không phải chẩn đoán.
        </p>
        <SourceList ids={['cleveland', 'harvard2020']} />
        <p>
          <b>Vì sao đi từng bước nhỏ.</b> Trong thử nghiệm ngẫu nhiên 467 người lớn, chặn hẳn internet trên điện thoại hai tuần giúp duy trì chú ý tốt hơn,
          nhưng chỉ khoảng một phần tư người giữ được việc chặn đủ ngày. Trong bốn thí nghiệm năm 2026, bảo người trẻ giữ mạng xã hội dưới 30 hoặc 60 phút mỗi
          ngày không cải thiện được tinh thần, chủ yếu vì khoảng 95% không giữ nổi mốc đó. Vì vậy chương trình đi từ việc dễ nhất, và mục tiêu là giảm so với mức của chính bạn chứ không đặt mốc cố định.
        </p>
        <SourceList ids={['castelo2025', 'bradley2026']} />
        <p>
          <b>Thói quen cần thời gian.</b> Một thói quen mới trung bình cần khoảng 66 ngày để thành tự động (từ 18 đến 254 ngày tùy người), và lỡ một ngày không
          ảnh hưởng đáng kể. Cứ làm tiếp.
        </p>
        <SourceList ids={['lally2010']} />
        <p>
          <b>Mức hỗ trợ.</b> Web chọn điểm xuất phát từ số phút điện thoại trung vị của bạn và 5 câu tự đánh giá, lấy mức cao hơn của hai tín hiệu. Mốc {TIER_MINUTES.moderateFrom} và{' '}
          {TIER_MINUTES.heavyFrom} phút mỗi ngày là mốc tạm để chọn điểm xuất phát, tham chiếu theo mức trung bình khoảng 314 phút của người tham gia thử nghiệm trên và mốc khoảng 4 giờ
          mỗi ngày mà một tổng quan năm 2026 dùng cho "dùng nặng". Chúng không phải ngưỡng chẩn đoán, và bạn có thể đổi cấp bất cứ lúc nào.
        </p>
        <SourceList ids={['ebster2026']} />
        <p>
          <b>Các nhãn bằng chứng.</b>
        </p>
        <ul className="dtx-legend">
          {ORDER.map((e) => (
            <li key={e}><b>{EVIDENCE_LABEL[e]}:</b> {EVIDENCE_MEANING[e]}</li>
          ))}
        </ul>
        <p className="hint">
          Nhiều việc ở đây có nhãn "Gián tiếp" hoặc "Chưa rõ" vì nghiên cứu thật sự chưa chắc. Web ghi đúng như vậy thay vì làm như mẹo nào cũng được chứng minh. Bạn có thể tự đo
          một thay đổi bằng thử nghiệm 14 ngày ở trang Dọn môi trường.
        </p>
      </div>
    </details>
  );
}

/** Khối hỗ trợ. Không chẩn đoán; chỉ nói khi nào nên tìm người giúp và tìm ai. */
export function SupportBox({ emphasis }: { emphasis: boolean }) {
  return (
    <details className="dtx-support" open={emphasis}>
      <summary>Cần hỗ trợ?</summary>
      <div className="dtx-why-body">
        <p>
          Web không thể chẩn đoán gì. Nếu việc lướt đang làm bạn mất ngủ kéo dài, bỏ bê việc học hoặc việc cần làm, hoặc bạn thấy lo lắng và khó chịu mạnh khi xa điện
          thoại, và đã thử giảm mà không được, hãy nói với bố mẹ, thầy cô, cán bộ tâm lý ở trường hoặc một chuyên gia sức khỏe tâm thần. Nói ra sớm thường nhẹ hơn là tự gồng.
        </p>
        <p>
          Nếu bạn dưới 18 tuổi hoặc đang lo cho một bạn nhỏ, Tổng đài quốc gia bảo vệ trẻ em <b>111</b> miễn phí, hoạt động 24/7. Đây là đường dây về trẻ em nói chung, không riêng việc dùng
          điện thoại.
        </p>
        <p className="hint">
          Nếu bạn dưới 16 tuổi, hãy cùng một người lớn bạn tin theo dõi chương trình này, nhất là khi lên cấp 4.
        </p>
      </div>
    </details>
  );
}

import type { Metadata } from "next";

export const metadata: Metadata = { title: "개인정보처리방침 · 플래너" };

export default function Privacy() {
  return (
    <main className="doc">
      <h1>개인정보처리방침</h1>
      <p>플래너는 운영자 본인이 쓰려고 만든 개인용 일정 관리 앱입니다. 새 가입은 받지 않습니다.</p>
      <h2>저장하는 정보</h2>
      <ul>
        <li>로그인에 쓰는 이메일 주소와 구글 계정의 기본 프로필(이름, 프로필 사진 주소)</li>
        <li>플래너에 입력한 일정, 할 일, 메모</li>
        <li>구글 캘린더를 연결한 경우 기본 캘린더의 일정과, 연결을 유지하는 데 필요한 토큰(암호화해 저장)</li>
        <li>공부 타이머 기록과 항목</li>
        <li>Blackboard 알림을 쓰는 경우 새 글과 변경의 종류, 과목명, 제목, 링크(30일 뒤 삭제), 과목별 내 점수와 평균, 표준편차, 중앙값(암호화해 저장). 학교 비밀번호는 저장하지 않습니다.</li>
        <li>안드로이드 앱을 쓰는 경우 알림을 보내는 데 필요한 기기 토큰과 알림 설정</li>
        <li>앱 잠금을 켜면 휴대폰이 지금 열린 앱의 이름을 확인하지만, 저장하거나 전송하지 않습니다.</li>
      </ul>
      <h2>구글 데이터의 사용</h2>
      <p>
        구글 캘린더 권한은 플래너와 캘린더의 일정을 서로 맞추는 데만 씁니다. 광고, 분석, AI 학습에 쓰지 않고 판매하지
        않습니다. 구글 API로 받은 정보는 제한적 사용 요건을 포함한{" "}
        <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API 서비스 사용자 데이터 정책</a>을
        따릅니다.
      </p>
      <h2>보관과 삭제</h2>
      <p>
        데이터는 Supabase(서울 지역)에 저장되고 Vercel을 통해 처리됩니다. 휴대폰에 변경을 알리는 신호는 Google의 Firebase Cloud
        Messaging으로 보내며, 신호에 일정 내용은 담지 않습니다. 그 밖의 제3자에게 제공하지 않습니다. 설정에서 구글
        캘린더 연결을 끊으면 토큰이 바로 삭제됩니다. 권한은{" "}
        <a href="https://myaccount.google.com/connections">구글 계정 설정</a>에서도 취소할 수 있습니다. 일정은 앱에서 지우면
        삭제됩니다.
      </p>
      <p>시행일: 2026년 12월 26일</p>
    </main>
  );
}

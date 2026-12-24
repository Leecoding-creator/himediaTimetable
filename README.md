# himediaTimetable

심화 생성형 AI활용 인재양성과정(조별멘토) 19회차 시간표 웹페이지입니다.

## 기능

- **메인 화면**: 오늘 수업 상태(현재 교시, 점심/저녁, 종료까지 남은 시간)와 다음 수업 날짜·시간
- **하루 시간표**: 위쪽 네모를 누르면 열림. 버튼, 스와이프, 달력으로 날짜 이동
- **웹앱(PWA)**: 홈 화면에 설치, 인터넷 없이도 시간표 확인 가능
- **익명 의견**: 왼쪽 아래 버튼. 디자인/앱 개선 의견을 남김. 앱에는 수정·삭제 기능이 없음

시간은 접속 기기와 관계없이 한국 시간 기준입니다.

## 구조

| 파일 | 역할 |
|---|---|
| `index.html` | 화면 전체 (빌드 과정 없음) |
| `manifest.webmanifest`, `icons/` | 홈 화면 설치 정보와 아이콘 |
| `sw.js` | 오프라인 저장 |
| `api/comments.js` | 의견 조회·추가 Vercel 함수 |
| `vercel.json` | `feedback` 브랜치 자동 배포 끔 |
| `FEEDBACK.md` (`feedback` 브랜치) | 저장된 의견 |

## 일정 수정

`index.html`의 `DATA`를 고칩니다. 날짜 뒤 `M`은 멘토링 데이(12~21시), `D`는 데모데이(11~17시), 없으면 강의(09~18시)입니다.

## 배포 (Vercel)

1. Vercel에서 이 저장소를 Import, Framework Preset은 `Other`
2. GitHub에서 fine-grained token 발급: 이 저장소만 선택, 권한은 `Contents: Read and write`
3. Vercel 환경변수 `GITHUB_TOKEN`에 토큰을 넣고 재배포

토큰은 코드나 저장소에 절대 넣지 않습니다. 토큰이 없어도 시간표는 동작하고 의견 기능만 꺼집니다.

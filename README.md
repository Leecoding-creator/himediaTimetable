# himediaTimetable

심화 생성형 AI활용 인재양성과정(조별멘토) 19회차 시간표 웹페이지입니다.

## 기능

- **메인 화면**: 오늘 수업 상태(현재 교시, 점심/저녁, 종료까지 남은 시간)와 다음 수업 날짜·시간
- **하루 시간표**: 위쪽 네모를 누르면 열림. 버튼, 스와이프, 달력으로 날짜 이동
- **웹앱(PWA)**: 홈 화면에 설치, 인터넷 없이도 시간표 확인 가능
- **의견 남기기**: 왼쪽 아래 버튼. 이름은 선택이며 관리자만 볼 수 있음
- **관리자 페이지**: `/admin`. 비밀번호 로그인 후 의견을 한 번에 수정·삭제

시간은 접속 기기와 관계없이 한국 시간 기준입니다.

## 구조

| 파일 | 역할 |
|---|---|
| `index.html` | 화면 전체 (빌드 과정 없음) |
| `manifest.webmanifest`, `icons/` | 홈 화면 설치 정보와 아이콘 |
| `sw.js` | 오프라인 저장 |
| `admin.html` | 관리자 페이지 |
| `api/comments.js` | 의견 조회·추가 (이름은 내보내지 않음) |
| `api/admin.js` | 관리자 로그인, 일괄 수정·삭제 |
| `api/_store.js` | GitHub 저장소 읽기·쓰기 |
| `vercel.json` | Vercel 설정 |

의견은 별도 비공개 저장소 `himedia-feedback`의 `FEEDBACK.md`에 저장됩니다. 이름이 들어 있으므로 공개로 바꾸면 안 됩니다.

## 일정 수정

`index.html`의 `DATA`를 고칩니다. 날짜 뒤 `M`은 멘토링 데이(12~21시), `D`는 데모데이(11~17시), 없으면 강의(09~18시)입니다.

## 배포 (Vercel)

1. Vercel에서 이 저장소를 Import, Framework Preset은 `Other`
2. GitHub에 비공개 저장소 `himedia-feedback` 생성
3. fine-grained token 발급: `himedia-feedback`만 선택, 권한은 `Contents: Read and write`
4. Vercel 환경변수를 넣고 재배포

| 환경변수 | 값 |
|---|---|
| `GITHUB_TOKEN` | 위에서 발급한 토큰 |
| `ADMIN_PASSWORD` | 관리자 비밀번호 (12자 이상, 다른 곳에서 쓰지 않는 것) |
| `FEEDBACK_REPO` | 저장소 이름이 다를 때만. 예: `아이디/저장소` |

토큰과 비밀번호는 코드나 저장소에 절대 넣지 않습니다. 없어도 시간표는 동작하고 의견 기능만 꺼집니다. 비밀번호를 바꾸고 재배포하면 기존 로그인은 모두 풀립니다.

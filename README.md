# himediaTimetable

심화 생성형 AI활용 인재양성과정(조별멘토) 19회차 시간표 웹페이지입니다.

## 기능

- **메인 화면**: 오늘 수업 상태(현재 교시, 점심/저녁, 종료까지 남은 시간)와 다음 수업 날짜·시간
- **하루 시간표**: 위쪽 네모를 누르면 열림. 버튼, 스와이프, 달력으로 날짜 이동
- **웹앱(PWA)**: 홈 화면에 설치, 인터넷 없이도 시간표 확인 가능
- **의견 남기기**: 왼쪽 아래 버튼. 로그인 없이 작성, 이름은 선택이며 관리자만 볼 수 있음
- **커뮤니티** (`/community`): 초대 코드와 닉네임으로 이용(로그인 불필요, 구글 로그인은 선택). 만든 것 공유, 설문·테스트 참여 요청, 사진 4장, 링크, 댓글
- **관리자** (`/admin`): 관리자 구글 계정으로 로그인. 의견 일괄 수정·삭제, 회원 차단. 글과 댓글은 커뮤니티에서 삭제

시간은 접속 기기와 관계없이 한국 시간 기준입니다.

## 구조

빌드 과정이 없는 정적 페이지이고, 데이터와 로그인은 Supabase가 맡습니다.

| 파일 | 역할 |
|---|---|
| `index.html` | 시간표와 의견 창 |
| `community.html`, `community.js` | 커뮤니티 |
| `admin.html` | 관리자 페이지 |
| `auth.js`, `app.css` | 커뮤니티·관리자 공용 |
| `config.js` | Supabase 주소와 공개용 키 |
| `supabase/schema.sql` | 테이블, 권한(RLS), 함수 |
| `sw.js`, `manifest.webmanifest`, `icons/` | 웹앱 설치와 오프라인 |
| `vendor/` | supabase-js |

## 일정 수정

`index.html`의 `DATA`를 고칩니다. 날짜 뒤 `M`은 멘토링 데이(12~21시), `D`는 데모데이(11~17시), 없으면 강의(09~18시)입니다.

## 배포

`main`에 push하면 Vercel이 자동으로 배포합니다. Vercel 환경변수는 필요 없습니다.

## Supabase 설정 (처음 한 번)

1. SQL Editor에서 `supabase/schema.sql` 실행 후, 맨 아래 주석의 `insert`에 초대 코드와 관리자 이메일을 넣어 실행
2. Authentication → Sign In / Providers에서 Allow anonymous sign-ins 켜기. 관리자 로그인용으로 Google 켜기
3. Authentication → URL Configuration에서 Site URL과 Redirect URLs에 배포 주소 등록

초대 코드 변경: `update private.settings set invite_code = '새코드';`

`config.js`의 키는 공개용(publishable)입니다. secret / service_role 키, 초대 코드, 구글 클라이언트 보안 비밀번호는 저장소에 넣지 않습니다.

# himediaTimetable

심화 생성형 AI활용 인재양성과정(조별멘토) 19회차 시간표 웹페이지입니다.

## 기능

- **메인 화면**: 오늘 수업 상태(현재 교시, 점심/저녁, 종료까지 남은 시간)와 다음 수업 날짜·시간
- **하루 시간표**: 위쪽 네모를 누르면 열림. 버튼, 스와이프, 달력으로 날짜 이동
- **모바일 화면** (`/m`): 컴퓨터에서 폰 화면으로 보기
- **웹앱(PWA)**: 홈 화면에 설치, 인터넷 없이도 시간표 확인 가능
- **의견 남기기**: 왼쪽 아래 버튼. 로그인 없이 작성, 이름은 선택이며 관리자만 볼 수 있음
- **커뮤니티** (`/community`): 이름과 비밀번호로 입장(처음 쓰는 이름은 자동 가입). 이름은 관리자만 보고, 공개되는 닉네임은 과일·동물로 자동 배정(변경 가능). 만든 것 공유, 설문·테스트 참여 요청, 사진 4장(붙여넣기 가능), 링크, 댓글. 위쪽에 지정석별 미니 갤러리. 자리 사진은 본인이 붙여넣기로만 올리고 닉네임과 연결되지 않음(명단의 이름으로 가입하면 자동 연결, 변경은 관리자)
- **관리자** (`/admin`): 관리자로 지정된 이름으로 입장. 의견 일괄 수정·삭제, 회원 차단, 비밀번호 초기화, 활동 기록

시간은 접속 기기와 관계없이 한국 시간 기준입니다.

## 구조

빌드 과정이 없는 정적 페이지이고, 데이터와 로그인은 Supabase가 맡습니다.

| 파일 | 역할 |
|---|---|
| `index.html` | 시간표와 의견 창 |
| `community.html`, `community.js` | 커뮤니티 |
| `admin.html` | 관리자 페이지 |
| `auth.js`, `app.css` | 커뮤니티·관리자 공용 |
| `schedule.js` | 일정 데이터와 시간 계산 |
| `float.js` | 다른 프로그램 위에 떠 있는 남은 시간 창 (데스크톱 크롬·엣지) |
| `snow.js` | 겨울(12~2월)에만 켜지는 눈 배경. 쌓인 눈을 굴려 눈사람을 만들 수 있다 |
| `embed.html` | 노션 등에 작은 칸으로 끼워 넣는 화면 (`/embed`) |
| `push.js` | 새 글 알림 켜기/끄기 (보내는 쪽은 `supabase/functions/push`) |
| `cheer.js` | 응원 글귀가 흩어지고 써지는 효과 |
| `config.js` | Supabase 주소와 공개용 키 |
| `supabase/*.sql` | 테이블, 권한(RLS), 함수 (번호 순서대로 실행) |
| `supabase/functions/enter` | 입장·자동 가입, 비밀번호 초기화 서버 함수 |
| `sw.js`, `manifest.webmanifest`, `icons/` | 웹앱 설치와 오프라인 |
| `vendor/` | supabase-js |

## 일정 수정

`schedule.js`의 `DATA`를 고칩니다. 날짜 뒤 `M`은 멘토링 데이(12~21시), `D`는 데모데이(11~17시), 없으면 강의(09~18시)입니다.

## 배포

`main`에 push하면 Vercel이 자동으로 배포합니다. Vercel 환경변수는 필요 없습니다.

## Supabase 설정 (처음 한 번)

1. SQL Editor에서 `supabase/001`~`008` SQL을 순서대로 실행
2. `supabase/functions/enter`를 배포 (JWT 검증 끔: 함수가 직접 확인함)
3. Authentication → Sign In / Providers에서 Allow new users to sign up과 익명 로그인 끄기 (가입은 서버 함수만 처리)
4. 자리 명단을 `private.roster`에, 노션 링크를 `public.class_links`에 넣기 (실명과 내부 링크라 저장소에는 올리지 않음)
5. 관리자가 쓸 이름으로 커뮤니티에 가입한 뒤 SQL 실행: `update public.profiles set is_admin = true where login_name = '이름';`

비밀번호는 Supabase Auth가 해시로 저장해서 관리자도 볼 수 없고, 초기화만 할 수 있습니다.

`config.js`의 키는 공개용(publishable)입니다. secret / service_role 키는 저장소에 넣지 않습니다.

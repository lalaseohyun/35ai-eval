// config.js — 행사 정보 · 명단 · 시상 · Firebase 설정

export const EVENT = {
  title: '교육과정 성과공유회',
  subtitle: '2026 군-학 연계교육 후반기',
  place: '제35사단 AI 교육장',
  when: '2026. 12. 9.(수) 14:00',
  // 대기 화면 QR과 짧은 주소가 가리킬 교육생 주소 (배포 주소)
  joinUrl: 'https://lalaseohyun.github.io/35ai-eval/',
  joinLabel: 'lalaseohyun.github.io/35ai-eval'
};

// 데이터는 김제 퀴즈 프로젝트의 /ev35 아래에 따로 둔다. 진행자 암호는 config/hostKey 그대로.
export const ROOT = 'ev35';

export const FIREBASE = {
  apiKey: 'AIzaSyBfC2mj0Wn5hxewk9mROxs-rtLLWHpt_yQ',
  authDomain: 'gimje-31fa2.firebaseapp.com',
  databaseURL: 'https://gimje-31fa2-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'gimje-31fa2',
  appId: '1:745554895893:web:871658b06bbabbcfe91a1c'
};

// 채점 항목 — 안내 문구는 운영계획 문장 그대로. 고쳐 쓰지 말 것.
export const ITEMS = [
  { key: 'value',      label: '활용가치',     desc: '일상이나 업무에서 의미 있는 활용 목적을 발견하였으며, 실질적인 활용 가능성이 있는가?' },
  { key: 'capability', label: 'AI 활용역량',  desc: '목적에 적합한 AI 도구와 기능을 선택하고 효과적으로 활용하였는가?' },
  { key: 'creativity', label: '창의구현력',   desc: '자신만의 아이디어를 구체적인 결과물로 구현하였는가?' },
  { key: 'growth',     label: '도전 및 성장', desc: '새로운 기술에 도전하고, 시행착오와 개선 과정을 통해 성장하였는가?' }
];
export const DEFAULT_SCORE = 7;

// 시드 명단. order는 명단 번호일 뿐 발표 순서가 아니다.
export const SEED_PRESENTERS = {
  p01: { order: 1,  name: '정준희', title: '멧돼지 위험도 예측 시스템', track: '전문' },
  p02: { order: 2,  name: '박건희', title: 'AI행정관', track: '전문' },
  p03: { order: 3,  name: '이재빈', title: '전역 계산기', track: '전문' },
  p04: { order: 4,  name: '김은숙', title: '당직일정공유', track: '전문' },
  p05: { order: 5,  name: '권하준', title: '부대달력', track: '전문' },
  p06: { order: 6,  name: '박진표', title: '인지전 방어체계', track: '전문', scored: false },
  p07: { order: 7,  name: '김준성', title: '군 기간병 자격취득 프로그램', track: '범용' },
  p08: { order: 8,  name: '이승용', title: '주식 고수되는 방법', track: '범용' },
  p09: { order: 9,  name: '임익산', title: '아침 주식 시세판', track: '범용' },
  p10: { order: 10, name: '안가희', title: '여행 한눈', track: '범용' },
  p11: { order: 11, name: '안선영', title: '레시피노트', track: '범용' },
  p12: { order: 12, name: '안현수', title: '라이프 매니지먼트', track: '범용' },
  p13: { order: 13, name: '안세준', title: '한국형 국방 사이버 보안 위험관리체계', track: '범용' },
  p14: { order: 14, name: '김재성', title: '나만의 주식투자 분석팁', track: '범용' }
};

// 참관 평가자 — 발표자와 함께 빔 입장 현황 동그라미로 미리 깔린다
export const OBSERVERS = {
  o1: { order: 101, name: '정찬우', role: '참모' },
  o2: { order: 102, name: '박장서', role: '준위' },
  o3: { order: 103, name: '남상민', role: '주무관' },
  o4: { order: 104, name: '박영태', role: '부단장', org: '전북대학교' },
  o5: { order: 105, name: '박에스더', role: '팀장' },
  o6: { order: 106, name: '이진호', role: '연구원' }
};

// 시상 — 산출 우선순위 순서(상위 상 먼저). 공개는 REVEAL_ORDER 순서.
export const AWARDS = [
  { key: 'innovation', label: 'AI혁신상',   count: 1, prize: ['Claude', '1년 이용권'],  meaning: '가장 높은 종합 평가를 받은 프로젝트' },
  { key: 'creativity', label: '창의구현상', count: 3, prize: ['Claude', '6개월 이용권'], meaning: '자신만의 아이디어를 결과물로 구현한 프로젝트' },
  { key: 'value',      label: '가치발견상', count: 4, prize: ['Claude', '3개월 이용권'], meaning: '일상과 업무에서 의미 있는 활용가치를 발견한 프로젝트' },
  { key: 'growth',     label: '도전성장상', count: 5, prize: ['', '도서상품권 2만원'],   meaning: '새로운 기술에 도전하며 성장한 프로젝트' }
];
export const REVEAL_ORDER = ['growth', 'value', 'creativity', 'innovation'];

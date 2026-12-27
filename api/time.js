// 서버의 현재 시각(밀리초). 기기 시계가 틀린 경우에도 시간표가 맞게 보이도록 화면이 이 값을 받아 쓴다
module.exports = (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ t: Date.now() }));
};

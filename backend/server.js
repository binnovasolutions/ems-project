// server.js
require('dotenv').config(); // Load biến môi trường từ file .env
const app = require('./src/app');

const PORT = process.env.PORT || 3080;

app.listen(PORT, () => {
  console.log(`=================================`);
  console.log(`🚀 binh-event Backend đang chạy!`);
  console.log(`👉 Cổng (Port): ${PORT}`);
  console.log(`👉 API: http://localhost:${PORT}/api/v1`);
  console.log(`👉 Health: http://localhost:${PORT}/health`);
  console.log(`=================================`);
});

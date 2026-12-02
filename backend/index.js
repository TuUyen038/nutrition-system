const app = require("./app");
const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Swagger docs at: http://localhost:${PORT}/api-docs`);
});

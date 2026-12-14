import { createServer } from "node:http";

createServer((request, response) => {
  if (request.url === "/store") {
    response.writeHead(200, { "content-type": "text/html" });
    response.end(`<!doctype html>
      <h1>Products</h1>
      <button id="buy">Buy Now</button>
      <p id="status"></p>
      <script>
        document.querySelector("#buy").addEventListener("click", () => {
          document.querySelector("#status").textContent = "Added Xbox controller to cart";
        });
      </script>`);
    return;
  }
  response.writeHead(200, { "content-type": "text/plain" });
  response.end("fixture server");
}).listen(43197, "127.0.0.1");

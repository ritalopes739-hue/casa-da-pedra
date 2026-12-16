const express = require("express");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;

app.get("/", (req, res) => {
  res.send("Casa da Pedra funcionando!");
});

app.post("/webhook", express.raw({ type: "application/json" }), (req, res) => {
  const secret = process.env.CASHINPAY_WEBHOOK_SECRET;
  const signature = req.get("X-CashinPay-Signature");

  if (!secret || !signature) return res.sendStatus(401);

  const expected = crypto
    .createHmac("sha256", secret)
    .update(req.body)
    .digest("hex");

  const received = Buffer.from(signature, "hex");
  const correct = Buffer.from(expected, "hex");

  if (
    received.length !== correct.length ||
    !crypto.timingSafeEqual(received, correct)
  ) {
    return res.sendStatus(401);
  }

  const event = JSON.parse(req.body.toString());

  if (event.event === "transaction.paid") {
    console.log("PIX PAGO:", event.data.id);
  }

  res.json({ received: true });
});

app.listen(PORT, () => {
  console.log("Servidor iniciado na porta " + PORT);
});


const express = require("express");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;

app.get("/", (req, res) => {
  res.status(200).send("Servidor Cashinpay funcionando!");
});

app.post(
  "/webhook",
  express.raw({ type: "application/json" }),
  (req, res) => {
    try {
      const secret = process.env.CASHINPAY_WEBHOOK_SECRET;
      const signature = req.get("X-CashinPay-Signature");

      if (!secret || !signature || !Buffer.isBuffer(req.body)) {
        return res.status(401).json({ error: "Unauthorized" });
      }

      const expected = crypto
        .createHmac("sha256", secret)
        .update(req.body)
        .digest("hex");

      const received = Buffer.from(signature, "hex");
      const expectedBuffer = Buffer.from(expected, "hex");

      if (
        received.length !== expectedBuffer.length ||
        !crypto.timingSafeEqual(received, expectedBuffer)
      ) {
        return res.status(401).json({ error: "Invalid signature" });
      }

      const event = JSON.parse(req.body.toString("utf8"));

      console.log("Evento recebido:", event.event);

      if (event.event === "transaction.paid") {
        console.log("Pagamento aprovado:", event.data.id);
        console.log("Valor:", event.data.amount.value);
      }

      if (event.event === "transaction.expired") {
        console.log("Pagamento expirado:", event.data.id);
      }

      return res.status(200).json({ received: true });

    } catch (error) {
      console.error("Erro no webhook:", error);
      return res.status(400).json({ error: "Invalid payload" });
    }
  }
);

app.listen(PORT, () => {
  console.log(`Servidor iniciado na porta ${PORT}`);
});

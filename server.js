
const express = require("express");
const crypto = require("crypto");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

// Configuração CORS
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header(
    "Access-Control-Allow-Methods",
    "GET, POST, OPTIONS"
  );
  res.header(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization"
  );

  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }

  next();
});

// Webhook CashinPay
app.post(
  "/webhook",
  express.raw({ type: "application/json" }),
  (req, res) => {
    try {
      const secret = process.env.CASHINPAY_WEBHOOK_SECRET;
      const signature = req.get("X-CashinPay-Signature");

      if (!secret || !signature) {
        return res.sendStatus(401);
      }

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

      if (event.event === "transaction.expired") {
        console.log("PIX EXPIRADO:", event.data.id);
      }

      if (event.event === "transaction.pending") {
        console.log("PIX PENDENTE:", event.data.id);
      }

      return res.json({ received: true });

    } catch (error) {
      console.error("Erro no webhook:", error);
      return res.sendStatus(400);
    }
  }
);

// Receber JSON nas demais rotas
app.use(express.json());

// Disponibilizar arquivos da loja
app.use(express.static(path.join(__dirname, "public")));

// Página inicial
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// Criar cobrança PIX
app.post("/criar-pix", async (req, res) => {
  try {
    const apiKey = process.env.CASHINPAY_API_KEY;

    if (!apiKey) {
      return res.status(500).json({
        error: "Chave da API não configurada."
      });
    }

    const { amount, customer } = req.body;

    if (
      !Number.isFinite(Number(amount)) ||
      Number(amount) < 5 ||
      Number(amount) > 10000
    ) {
      return res.status(400).json({
        error: "O valor deve ser entre R$ 5 e R$ 10.000."
      });
    }

    if (
      !customer ||
      !customer.name ||
      !customer.email ||
      !customer.phone
    ) {
      return res.status(400).json({
        error: "Informe nome, email e telefone do cliente."
      });
    }

    const resposta = await fetch(
      "https://api.cashinpaybr.com/api/v1/transactions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          amount: Number(amount),
          customer: {
            name: customer.name,
            email: customer.email,
            phone: customer.phone
          },
          description: "Compra na Casa da Pedra"
        })
      }
    );

    const resultado = await resposta.json();

    if (!resposta.ok) {
      console.error("Erro CashinPay:", resultado);

      return res.status(resposta.status).json({
        error: "Não foi possível criar o PIX."
      });
    }

    const dados = resultado.data || resultado;
    const pix = dados.pix || {};

    return res.json({
      success: true,
      transaction_id: dados.id,
      status: dados.status,
      qrcode: pix.qrcode,
      copy_paste: pix.copy_paste
    });

  } catch (error) {
    console.error("Erro ao criar PIX:", error);

    return res.status(500).json({
      error: "Erro interno ao criar cobrança PIX."
    });
  }
});

// Iniciar servidor
app.listen(PORT, "0.0.0.0", () => {
  console.log("Servidor iniciado na porta " + PORT);
});



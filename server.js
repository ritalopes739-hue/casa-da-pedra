
const express = require("express");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }

  next();
});
// Webhook: manter o corpo original para validar a assinatura
app.post(
  "/webhook",
  express.raw({ type: "application/json" }),
  (req, res) => {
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

    let event;

    try {
      event = JSON.parse(req.body.toString());
    } catch {
      return res.sendStatus(400);
    }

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
  }
);

// JSON para as demais rotas
app.use(express.json());

// Página inicial
app.get("/", (req, res) => {
  res.sendFile(__dirname + "/public/index.html");
});
  res.send("Casa da Pedra funcionando!");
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
      !amount ||
      Number(amount) < 5 ||
      Number(amount) > 10000 ||
      !Number.isFinite(Number(amount))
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
          "Authorization": `Bearer ${apiKey}`,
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
      console.error("Erro CashinPay:", resposta.status, resultado);

      return res.status(resposta.status).json({
        error: "Não foi possível criar o PIX.",
        details: resultado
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

  } catch (erro) {
    console.error("Erro ao criar PIX:", erro);

    return res.status(500).json({
      error: "Erro interno ao criar cobrança PIX."
    });
  }
});

// Iniciar servidor
app.listen(PORT, () => {
  console.log("Servidor iniciado na porta " + PORT);
});


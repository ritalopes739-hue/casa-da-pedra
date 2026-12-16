
const express = require("express");
const crypto = require("crypto");
const path = require("path");
const QRCode = require("qrcode");

const app = express();
const PORT = process.env.PORT || 3000;

const orders = new Map();

const MIN_PIX = 10;
const MAX_PIX = 1000;

const products = {
  "kit-pedra": { name: "Kit Pedra-Sabão Artesanal Maciça", price: 845.99, type: "kit" },
  "kit-mineral": { name: "Kit Mineral / Granito Moderno", price: 699.90, type: "kit" },
  "kit-popular": { name: "Kit Popular Básico", price: 349.90, type: "kit" },
  "kit-premium": { name: "Kit Premium Sofisticado", price: 945.99, type: "kit" },

  "pedra-2l": { name: "Pedra-Sabão — Panela 2L", price: 280, type: "extra" },
  "pedra-3l": { name: "Pedra-Sabão — Panela 3L", price: 330, type: "extra" },
  "pedra-4l": { name: "Pedra-Sabão — Panela 4L", price: 380, type: "extra" },
  "pedra-frigideira": { name: "Pedra-Sabão — Frigideira 24cm", price: 260, type: "extra" },

  "mineral-c16": { name: "Mineral — Caçarola 16cm", price: 95, type: "extra" },
  "mineral-c20": { name: "Mineral — Caçarola 20cm", price: 120, type: "extra" },
  "mineral-c24": { name: "Mineral — Caçarola 24cm", price: 145, type: "extra" },
  "mineral-p18": { name: "Mineral — Panela 18cm", price: 90, type: "extra" },
  "mineral-p22": { name: "Mineral — Panela 22cm", price: 115, type: "extra" },
  "mineral-f24": { name: "Mineral — Frigideira 24cm", price: 110, type: "extra" },
  "mineral-w28": { name: "Mineral — Wok 28cm", price: 145, type: "extra" },

  "popular-p16": { name: "Popular — Panela 16cm", price: 45, type: "extra" },
  "popular-p18": { name: "Popular — Panela 18cm", price: 55, type: "extra" },
  "popular-p20": { name: "Popular — Panela 20cm", price: 65, type: "extra" },
  "popular-c22": { name: "Popular — Caçarola 22cm", price: 75, type: "extra" },
  "popular-f22": { name: "Popular — Frigideira 22cm", price: 60, type: "extra" },

  "premium-c16": { name: "Premium — Caçarola 16cm", price: 160, type: "extra" },
  "premium-c20": { name: "Premium — Caçarola 20cm", price: 190, type: "extra" },
  "premium-c24": { name: "Premium — Caçarola 24cm", price: 220, type: "extra" },
  "premium-c28": { name: "Premium — Caçarola 28cm", price: 250, type: "extra" },
  "premium-p18": { name: "Premium — Panela 18cm", price: 150, type: "extra" },
  "premium-p22": { name: "Premium — Panela 22cm", price: 180, type: "extra" },
  "premium-f24": { name: "Premium — Frigideira 24cm", price: 190, type: "extra" },
  "premium-w28": { name: "Premium — Wok 28cm", price: 230, type: "extra" }
};

function digits(value) {
  return String(value || "").replace(/\D/g, "");
}

function validCPF(value) {
  const cpf = digits(value);

  if (cpf.length !== 11 || /^(\d)\1+$/.test(cpf)) return false;

  let sum = 0;

  for (let i = 0; i < 9; i++) {
    sum += Number(cpf[i]) * (10 - i);
  }

  let digit = (sum * 10) % 11;
  if (digit === 10) digit = 0;
  if (digit !== Number(cpf[9])) return false;

  sum = 0;

  for (let i = 0; i < 10; i++) {
    sum += Number(cpf[i]) * (11 - i);
  }

  digit = (sum * 10) % 11;
  if (digit === 10) digit = 0;

  return digit === Number(cpf[10]);
}

function calculateOrder(cart) {
  if (!Array.isArray(cart) || cart.length === 0) {
    throw new Error("Carrinho vazio.");
  }

  let kitTotal = 0;
  let extraTotal = 0;
  let extraCount = 0;
  let hasKit = false;
  const items = [];

  for (const item of cart) {
    const product = products[item.id];
    const quantity = Number(item.quantity);

    if (!product || !Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
      throw new Error("Produto ou quantidade inválida.");
    }

    const subtotal = product.price * quantity;

    if (product.type === "kit") {
      kitTotal += subtotal;
      hasKit = true;
    } else {
      extraTotal += subtotal;
      extraCount += quantity;
    }

    items.push({
      id: item.id,
      name: product.name,
      quantity,
      unit_price: product.price,
      subtotal
    });
  }

  let rate = 0;

  if (hasKit) {
    if (extraCount === 1) rate = 0.05;
    else if (extraCount === 2) rate = 0.10;
    else if (extraCount === 3) rate = 0.15;
    else if (extraCount >= 4) rate = 0.20;
  }

  const discount = Math.round(extraTotal * rate * 100) / 100;
  const total = Math.round((kitTotal + extraTotal - discount) * 100) / 100;

  return {
    items,
    kitTotal,
    extraTotal,
    extraCount,
    discount,
    discountRate: rate,
    total
  };
}

// CORS
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") return res.sendStatus(204);

  next();
});

// WEBHOOK
app.post(
  "/webhook",
  express.raw({ type: "application/json" }),
  (req, res) => {
    try {
      const secret = process.env.CASHINPAY_WEBHOOK_SECRET;
      const signature = req.get("X-CashinPay-Signature");

      if (!secret || !signature || !Buffer.isBuffer(req.body)) {
        return res.sendStatus(401);
      }

      const expected = crypto
        .createHmac("sha256", secret)
        .update(req.body)
        .digest();

      if (!/^[a-f0-9]{64}$/i.test(signature)) {
        return res.sendStatus(401);
      }

      const received = Buffer.from(signature, "hex");

      if (
        received.length !== expected.length ||
        !crypto.timingSafeEqual(received, expected)
      ) {
        return res.sendStatus(401);
      }

      const event = JSON.parse(req.body.toString());
      const data = event.data || {};
      const transactionId = String(data.id || "");
      const externalId = String(data.external_id || "");

      const order =
        orders.get(transactionId) ||
        orders.get(externalId);

      if (order) {
        const amountValue = Number(
          data.amount && (
            data.amount.value !== undefined
              ? data.amount.value
              : Number(data.amount.cents) / 100
          )
        );

        if (
          event.event === "transaction.paid" &&
          Number.isFinite(amountValue) &&
          Math.abs(amountValue - order.total) < 0.01
        ) {
          order.status = "paid";
          order.paidAt = data.paid_at || new Date().toISOString();
          console.log("PIX CONFIRMADO:", order.id);
        }

        if (event.event === "transaction.expired") {
          order.status = "expired";
          console.log("PIX EXPIRADO:", order.id);
        }

        if (event.event === "transaction.pending") {
          order.status = "pending";
        }
      }

      return res.json({ received: true });

    } catch (error) {
      console.error("Erro no webhook:", error);
      return res.sendStatus(400);
    }
  }
);

// JSON nas demais rotas
app.use(express.json({ limit: "100kb" }));

// Arquivos da loja
app.use(express.static(path.join(__dirname, "public")));

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// CRIAR PEDIDO E PIX
app.post("/criar-pix", async (req, res) => {
  try {
    const apiKey = process.env.CASHINPAY_API_KEY;

    if (!apiKey) {
      return res.status(500).json({
        error: "Chave da API não configurada."
      });
    }

    const { cart, customer, address } = req.body;

    if (!customer || !address) {
      return res.status(400).json({
        error: "Informe os dados do cliente e o endereço."
      });
    }

    const name = String(customer.name || "").trim();
    const email = String(customer.email || "").trim();
    const phone = digits(customer.phone);
    const cpf = digits(customer.document);

    if (name.length < 3 || name.length > 120) {
      return res.status(400).json({ error: "Informe o nome completo." });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: "E-mail inválido." });
    }

    if (phone.length < 10 || phone.length > 13) {
      return res.status(400).json({ error: "Telefone inválido." });
    }

    if (!validCPF(cpf)) {
      return res.status(400).json({ error: "CPF inválido." });
    }

    const requiredAddress = [
      address.cep,
      address.street,
      address.number,
      address.neighborhood,
      address.city,
      address.state
    ];

    if (requiredAddress.some(value => !String(value || "").trim())) {
      return res.status(400).json({
        error: "Preencha o endereço completo."
      });
    }

    const orderData = calculateOrder(cart);

    if (orderData.total < MIN_PIX) {
      return res.status(400).json({
        error: "O valor mínimo por cobrança PIX é R$ 10,00."
      });
    }

    if (orderData.total > MAX_PIX) {
      return res.status(400).json({
        error: "Atenção! Limite da promoção. Nossa promoção é válida somente para compras de até R$ 1.000,00. O valor total do seu pedido ultrapassou esse limite. Retire alguns produtos do carrinho para concluir sua compra e aproveitar a promoção. Agradecemos sua compreensão!"
      });
    }

    const orderId = "pedido_" + crypto.randomUUID();

    const payload = {
      amount: orderData.total,
      transaction_id: orderId,
      customer: {
        name,
        email,
        phone,
        document: cpf
      },
      description: "Compra na Casa da Pedra"
    };

    const resposta = await fetch(
      "https://api.cashinpaybr.com/api/v1/transactions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(30000)
      }
    );

    const resultado = await resposta.json();

    if (!resposta.ok) {
      console.error("Erro CashinPay:", resultado);

      return res.status(502).json({
        error: "A CashinPay não conseguiu criar o PIX. Tente novamente."
      });
    }

    const dados = resultado.data || resultado;
    const pix = dados.pix || {};
    const transactionId = String(dados.id || orderId);

    if (!pix.qrcode || !pix.copy_paste) {
      console.error("Resposta PIX incompleta:", resultado);

      return res.status(502).json({
        error: "A CashinPay não retornou os dados do PIX."
      });
    }

    // GERA A IMAGEM DO QR CODE NO PRÓPRIO SERVIDOR
    const pixText = String(pix.copy_paste).trim();

    let qrCodeImage;

    try {
      qrCodeImage = await QRCode.toDataURL(pixText, {
        width: 400,
        margin: 3,
        errorCorrectionLevel: "M",
        type: "image/png"
      });
    } catch (qrError) {
      console.error("Erro ao gerar imagem QR Code:", qrError);

      return res.status(500).json({
        error: "Não foi possível gerar a imagem do QR Code. Tente novamente."
      });
    }

    const order = {
      id: orderId,
      transactionId,
      status: dados.status || "pending",
      customer: {
        name,
        email,
        phone,
        document: cpf
      },
      address: {
        cep: String(address.cep).trim(),
        street: String(address.street).trim(),
        number: String(address.number).trim(),
        complement: String(address.complement || "").trim(),
        neighborhood: String(address.neighborhood).trim(),
        city: String(address.city).trim(),
        state: String(address.state).trim()
      },
      items: orderData.items,
      kitTotal: orderData.kitTotal,
      extraTotal: orderData.extraTotal,
      discount: orderData.discount,
      total: orderData.total,
      createdAt: new Date().toISOString()
    };

    orders.set(orderId, order);
    orders.set(transactionId, order);

    return res.json({
      success: true,
      order_id: orderId,
      transaction_id: transactionId,
      status: order.status,
      amount: order.total,
      qrcode: pix.qrcode,
      copy_paste: pixText,
      qr_code_image: qrCodeImage
    });

  } catch (error) {
    console.error("Erro ao criar pedido/PIX:", error);

    return res.status(500).json({
      error: error.message || "Erro interno ao criar PIX."
    });
  }
});

// CONSULTAR STATUS DO PEDIDO
app.get("/pedido/:id", (req, res) => {
  const order = orders.get(String(req.params.id));

  if (!order) {
    return res.status(404).json({
      error: "Pedido não encontrado nesta sessão do servidor."
    });
  }

  return res.json({
    order_id: order.id,
    status: order.status,
    total: order.total,
    paid_at: order.paidAt || null
  });
});

// INICIAR SERVIDOR
app.listen(PORT, "0.0.0.0", () => {
  console.log("Servidor iniciado na porta " + PORT);
});

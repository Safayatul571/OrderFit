export type ExtractedOrderData = {
  buyer: string;
  product: string;
  quantity: string;
  unit_price: number | null;
  due: string;
  product_category: string;
  fabric_type: string;
  fabric_composition: string;
  fabric_gsm: number | null;
  size_range: string;
  size_breakdown: string;
};

export type FieldStatus = "found" | "missing";

export type ParsedOrderMessage = {
  data: ExtractedOrderData;
  status: Record<keyof ExtractedOrderData, FieldStatus>;
};

const normalizeDigits = (value: string): string => {
  const banglaDigits = "০১২৩৪৫৬৭৮৯";

  return value.replace(/[০-৯]/g, (digit) =>
    String(banglaDigits.indexOf(digit))
  );
};

const extractField = (
  message: string,
  labels: string[]
): string => {
  for (const label of labels) {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    const pattern = new RegExp(
      `(?:^|\\n)\\s*(?:${escaped})\\s*[:：=\\-]\\s*([^\\n]+)`,
      "i"
    );

    const match = message.match(pattern);

    if (match?.[1]) return match[1].trim();
  }

  return "";
};

const extractNumber = (value: string): number | null => {
  if (!value) return null;

  const normalized = normalizeDigits(value).replace(/,/g, "");
  const match = normalized.match(/\d+(?:\.\d+)?/);

  if (!match) return null;

  const number = Number(match[0]);
  return Number.isFinite(number) ? number : null;
};

const firstCapture = (
  message: string,
  patterns: RegExp[]
): string => {
  for (const pattern of patterns) {
    const match = message.match(pattern);
    if (match?.[1]) return match[1].trim();
  }

  return "";
};

const cleanPhrase = (value: string): string => {
  return value
    .replace(/^[\s,:;.!?-]+|[\s,:;.!?-]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
};

const extractConversationalQuantity = (message: string): string => {
  const match = message.match(
    /\b\d[\d,]*(?:\.\d+)?\s*(?:pcs?|pieces?|units?|পিস|টা|খানা)\b/i
  );

  return match?.[0] ? cleanPhrase(match[0]) : "";
};

const extractConversationalProduct = (message: string): string => {
  const quantityMatch = message.match(
    /\b\d[\d,]*(?:\.\d+)?\s*(?:pcs?|pieces?|units?|পিস|টা|খানা)\b/i
  );

  if (!quantityMatch || quantityMatch.index === undefined) return "";

  const afterQuantity = message.slice(
    quantityMatch.index + quantityMatch[0].length
  );

  const candidate = firstCapture(afterQuantity, [
    /^\s*(?:of\s+)?(.+?)(?=\s+(?:order|ordered|confirm(?:ed)?|lagbe|dorkar|chai|price|rate|delivery|deliver|fabric|gsm|size|per piece|each|er jonno|jonno)\b|[,;\n.]|$)/i,
  ]);

  const cleaned = cleanPhrase(candidate);

  if (
    !cleaned ||
    /^(?:order|delivery|price|fabric|gsm|size)$/i.test(cleaned)
  ) {
    return "";
  }

  return cleaned;
};

const extractConversationalPrice = (message: string): number | null => {
  const patterns = [
    /\b(?:per\s+piece|each|proti\s+piece|proti\s+pis|per\s+pc)\s*(?:price|rate)?\s*(?:is|:|=)?\s*(?:৳|tk\.?|taka|bdt)?\s*(\d[\d,]*(?:\.\d+)?)/i,
    /(?:৳|tk\.?|taka|bdt)\s*(\d[\d,]*(?:\.\d+)?)(?:\s*(?:per\s+piece|each|\/\s*pc))?/i,
    /\b(?:price|rate|dam|dor)\s*(?:is|:|=|hobe|হবে)?\s*(?:৳|tk\.?|taka|bdt)?\s*(\d[\d,]*(?:\.\d+)?)/i,
    /(\d[\d,]*(?:\.\d+)?)\s*(?:taka|tk\.?|৳|bdt)\s*(?:per\s+piece|each|\/\s*pc)/i,
  ];

  const value = firstCapture(message, patterns);
  return extractNumber(value);
};

const normalizeDueDate = (value: string): string => {
  const input = value.trim();
  if (!input) return "";

  let year = 0;
  let month = 0;
  let day = 0;

  const isoMatch = input.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const namedMatch = input.match(
    /^(\d{1,2})\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s*,?\s*(\d{4})$/i
  );
  const numericMatch = input.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);

  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
  } else if (namedMatch) {
    const months = [
      "january", "february", "march", "april", "may", "june",
      "july", "august", "september", "october", "november", "december",
    ];
    month = months.findIndex((name) =>
      name.startsWith(namedMatch[2].toLowerCase())
    ) + 1;
    day = Number(namedMatch[1]);
    year = Number(namedMatch[3]);
  } else if (numericMatch) {
    day = Number(numericMatch[1]);
    month = Number(numericMatch[2]);
    year = Number(numericMatch[3]);
    if (year < 100) year += year < 50 ? 2000 : 1900;
  } else {
    return "";
  }

  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    month < 1 ||
    month > 12 ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return "";
  }

  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
};

const extractConversationalDue = (message: string): string => {
  return firstCapture(message, [
    /\b(?:delivery|deliver|shipment|ship|deadline)\s*(?:date\s*)?(?:(?:is|hobe|will\s+be|by|within)\s*)?(\d{1,2}\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s*,?\s*\d{4}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4})/i,
    /\b(\d{1,2}\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s*,?\s*\d{4})\b/i,
  ]);
};

const extractConversationalFabric = (message: string): string => {
  return firstCapture(message, [
    /\bfabric\s*(?:will\s+be|is|hobe|হবে|:)?\s*([a-z][a-z -]{2,35}?)(?=\s*(?:,|\.|;|\b(?:composition|gsm|size|delivery|price|order)\b|$))/i,
    /\b([a-z]+(?:\s+[a-z]+){0,2})\s+fabric\b/i,
    /(?:kapor|কাপড়|কাপড়)\s*(?:hobe|হবে|is|:)?\s*([a-z][a-z -]{2,35}?)(?=\s*(?:,|\.|;|$))/i,
  ]);
};

const extractConversationalComposition = (message: string): string => {
  return firstCapture(message, [
    /\b(\d{1,3}\s*%\s*(?:cotton|polyester|viscose|elastane|spandex|nylon)(?:\s*(?:\/|\+|and)\s*\d{1,3}\s*%\s*[a-z]+)?)/i,
    /\b(composition\s*(?:is|:)?\s*[a-z0-9% /+-]{3,45})/i,
  ]);
};

const extractConversationalGsm = (message: string): number | null => {
  const value = firstCapture(message, [
    /\b(\d{2,4})\s*(?:gsm|g\s*\/\s*m(?:2|²))\b/i,
    /\bgsm\s*(?:is|:|=)?\s*(\d{2,4})\b/i,
  ]);

  return extractNumber(value);
};

const extractConversationalSize = (message: string): string => {
  return firstCapture(message, [
    /\b(?:size|sizes|size range)\s*(?:will be|is|hobe|:)?\s*((?:xxs|xs|s|m|l|xl|xxl|xxxl)(?:\s*(?:-|to|through)\s*(?:xxs|xs|s|m|l|xl|xxl|xxxl))?(?:\s*,\s*(?:xxs|xs|s|m|l|xl|xxl|xxxl))*)\b/i,
    /\b((?:xxs|xs|s|m|l|xl|xxl|xxxl)\s*(?:-|to)\s*(?:xxs|xs|s|m|l|xl|xxl|xxxl))\b/i,
  ]);
};

const extractConversationalSizeBreakdown = (message: string): string => {
  const pattern = /\b(XXXL|XXL|XXS|XL|XS|S|M|L)\s*[-:=]\s*(\d[\d,]*)\b/gi;
  const rows: Array<{ size: string; quantity: number }> = [];
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(message)) !== null) {
    rows.push({
      size: match[1].toUpperCase(),
      quantity: Number(match[2].replace(/,/g, "")),
    });
  }

  return rows.length > 0 ? JSON.stringify(rows) : "";
};

export function parseOrderMessage(rawMessage: string): ParsedOrderMessage {
  const message = normalizeDigits(rawMessage);

  const buyer = extractField(message, [
    "buyer",
    "buyer name",
    "customer",
    "customer name",
    "ক্রেতা",
    "বায়ার",
    "বায়ার",
    "কাস্টমার",
    "প্রতিষ্ঠান",
  ]);

  const labelledProduct = extractField(message, [
    "product",
    "product name",
    "item",
    "style",
    "garment",
    "পণ্য",
    "প্রোডাক্ট",
    "প্রোডাক্টের নাম",
    "আইটেম",
    "স্টাইল",
    "গার্মেন্টস",
  ]);

  const labelledQuantity = extractField(message, [
    "quantity",
    "order quantity",
    "qty",
    "pcs",
    "পরিমাণ",
    "অর্ডারের পরিমাণ",
    "কোয়ান্টিটি",
    "কোয়ান্টিটি",
    "পিস",
  ]);

  const unitPriceText = extractField(message, [
    "unit price",
    "price per piece",
    "price/pc",
    "rate",
    "দর",
    "প্রতি পিস মূল্য",
    "ইউনিট প্রাইস",
    "প্রতি পিস",
  ]);

  const due = extractField(message, [
    "due date",
    "delivery date",
    "shipment date",
    "deadline",
    "ডেলিভারি তারিখ",
    "ডেলিভারি",
    "শিপমেন্ট",
    "শেষ তারিখ",
  ]);

  const productCategory = extractField(message, [
    "category",
    "product category",
    "ক্যাটাগরি",
    "পণ্যের ধরন",
  ]);

  const fabricType = extractField(message, [
    "fabric type",
    "fabric",
    "কাপড়ের ধরন",
    "ফেব্রিক",
    "ফেব্রিক টাইপ",
  ]);

  const fabricComposition = extractField(message, [
    "fabric composition",
    "composition",
    "কাপড়ের কম্পোজিশন",
    "কম্পোজিশন",
  ]);

  const gsmText = extractField(message, [
    "fabric gsm",
    "gsm",
    "জিএসএম",
  ]);

  const sizeRange = extractField(message, [
    "size range",
    "sizes",
    "size",
    "সাইজ রেঞ্জ",
    "সাইজ",
  ]);

  const sizeBreakdown = extractField(message, [
    "size breakdown",
    "size ratio",
    "size wise quantity",
    "সাইজ ব্রেকডাউন",
    "সাইজ অনুযায়ী পরিমাণ",
    "সাইজ অনুযায়ী পরিমাণ",
  ]);

  const data: ExtractedOrderData = {
    buyer,
    product: labelledProduct || extractConversationalProduct(message),
    quantity: labelledQuantity || extractConversationalQuantity(message),
    unit_price:
      extractNumber(unitPriceText) ??
      extractConversationalPrice(message),
    due: normalizeDueDate(due || extractConversationalDue(message)),
    product_category: productCategory,
    fabric_type: fabricType || extractConversationalFabric(message),
    fabric_composition:
      fabricComposition || extractConversationalComposition(message),
    fabric_gsm:
      extractNumber(gsmText) ?? extractConversationalGsm(message),
    size_range: sizeRange || (extractConversationalSizeBreakdown(message) ? JSON.parse(extractConversationalSizeBreakdown(message)).map((row: { size: string }) => row.size).join(", ") : extractConversationalSize(message)),
    size_breakdown: sizeBreakdown || extractConversationalSizeBreakdown(message),
  };

  const status = Object.fromEntries(
    Object.entries(data).map(([key, value]) => [
      key,
      value !== null && String(value).trim() !== "" ? "found" : "missing",
    ])
  ) as Record<keyof ExtractedOrderData, FieldStatus>;

  return { data, status };
}



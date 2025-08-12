// ================== Config ==================
const LOGO_URL  = 'img/logo_show.jpg';         // Logo de la empresa
const FIRMA_URL = 'img/Firma_Vendedor.png';   // Firma del vendedor
const RUC_EMPRESA = '80044559-7';

// ================== Estado ==================
let contador = 0;

// ================== Utilidades ==================
function formatearNumero(numero) {
  const numberString = (numero || '').toString().replace(/\D/g, '');
  if (!numberString) return '0';
  const parts = [];
  for (let i = numberString.length; i > 0; i -= 3) {
    parts.push(numberString.substring(Math.max(0, i - 3), i));
  }
  return parts.reverse().join('.');
}

// Carga como DataURL con fetch
async function cargarImagenComoDataURL(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`No se pudo cargar ${url}: ${res.status} ${res.statusText}`);
  const blob = await res.blob();
  return await new Promise((ok) => {
    const reader = new FileReader();
    reader.onload = () => ok(reader.result);
    reader.readAsDataURL(blob);
  });
}

// Fallback: carga vía <img> y devuelve PNG DataURL (evita problemas JPEG CMYK/progresivo)
async function cargarComoPNG_viaImage(url) {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = url;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  return canvas.toDataURL('image/png');
}

// Carga robusta: intenta fetch->PNG; si falla, usa <img>->PNG
async function cargarPNGRobusto(url) {
  try {
    const data = await cargarImagenComoDataURL(url);
    // Convertimos a PNG en canvas para estandarizar
    const img = new Image();
    img.src = data;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    return c.toDataURL('image/png');
  } catch (e) {
    console.warn('fetch falló, usando <img> como fallback para:', url, e);
    return await cargarComoPNG_viaImage(url);
  }
}

// Escala manteniendo proporción a un máximo (valores “mm” relativos para jsPDF)
function escalarAjustando(anchoPx, altoPx, maxAnchoMM, maxAltoMM) {
  const ratio = Math.min(maxAnchoMM / anchoPx, maxAltoMM / altoPx);
  return { w: anchoPx * ratio, h: altoPx * ratio };
}

// ================== UI ==================
function agregarProducto() {
  const container = document.getElementById("productosContainer");
  const fieldset = document.createElement("fieldset");
  fieldset.className = "producto-item";
  fieldset.innerHTML = `
    <legend>Producto ${contador + 1}</legend>
    <div class="form-group">
      <label>Nombre del Producto:</label>
      <input type="text" class="producto-nombre" required>
    </div>
    <div class="form-group">
      <label>Precio (Gs):</label>
      <input type="text" class="producto-precio" required>
    </div>
    <div class="form-group">
      <label>Cantidad:</label>
      <input type="number" class="producto-cantidad" value="1" min="1" required>
    </div>
    <div class="form-group">
      <label>Observaciones:</label>
      <input type="text" class="producto-observacion" placeholder="Color, modelo, etc. (opcional)">
    </div>
    <button type="button" class="btn-eliminar" title="Eliminar producto">❌ Eliminar</button>
  `;
  container.appendChild(fieldset);
  contador++;

  const precioInput = fieldset.querySelector('.producto-precio');
  const cantidadInput = fieldset.querySelector('.producto-cantidad');
  const eliminarBtn = fieldset.querySelector('.btn-eliminar');

  precioInput.addEventListener('input', (e) => {
    const value = e.target.value.replace(/\D/g, '');
    e.target.value = formatearNumero(value);
    calcularTotal();
  });
  cantidadInput.addEventListener('input', calcularTotal);

  eliminarBtn.addEventListener('click', () => {
    fieldset.remove();
    recalcularNumeracion();
    calcularTotal();
  });

  calcularTotal();
}

function recalcularNumeracion() {
  const items = document.querySelectorAll('#productosContainer fieldset legend');
  items.forEach((leg, idx) => (leg.textContent = `Producto ${idx + 1}`));
  contador = items.length;
}

function calcularTotal() {
  let total = 0;
  const precios = document.querySelectorAll('.producto-precio');
  const cantidades = document.querySelectorAll('.producto-cantidad');

  precios.forEach((precioInput, i) => {
    const precio = parseInt(precioInput.value.replace(/\./g, '')) || 0;
    const cantidad = parseInt(cantidades[i].value) || 0;
    total += precio * cantidad;
  });

  document.getElementById('totalEnPantalla').textContent = `Total: Gs. ${formatearNumero(total)}`;
}

// ================== PDF ==================
async function generarPDF() {
  const nombre = document.getElementById("nombreCliente").value.trim();
  if (!nombre) { alert("Por favor, ingresá el nombre del cliente."); return; }

  const nombres = document.querySelectorAll('.producto-nombre');
  if (nombres.length === 0) { alert("Agregá al menos un producto."); return; }

  const precios = document.querySelectorAll('.producto-precio');
  const cantidades = document.querySelectorAll('.producto-cantidad');
  const observaciones = document.querySelectorAll('.producto-observacion');

  // Cargar imágenes robustamente
  let logoPNG = '', firmaPNG = '';
  try { logoPNG  = await cargarPNGRobusto(LOGO_URL); }  catch (e) { console.warn('LOGO:', e); }
  try { firmaPNG = await cargarPNGRobusto(FIRMA_URL); } catch (e) { console.warn('FIRMA:', e); }

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });

  const fecha = new Date().toLocaleDateString();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();

  // Encabezado
  doc.setFontSize(16);
  doc.text("Presupuesto de Producto", pageW / 2, 16, { align: "center" });

  doc.setFontSize(10);
  doc.text(`Fecha: ${fecha}`, 14, 26);
  doc.text(`Cliente: ${nombre}`, 14, 32);

  // Logo + RUC (empresa)
  if (logoPNG) {
    const img = new Image(); img.src = logoPNG; await img.decode();
    const sizeLogo = escalarAjustando(img.width, img.height, 28, 15); // mm
    const logoX = pageW - sizeLogo.w - 12;
    const logoY = 10;
    doc.addImage(logoPNG, 'PNG', logoX, logoY, sizeLogo.w, sizeLogo.h, undefined, 'FAST');
    doc.setFontSize(9);
    doc.text(`SHOW S.A.  R.U.C.: ${RUC_EMPRESA}`, logoX + sizeLogo.w, logoY + sizeLogo.h + 4, { align: "right" });
  }

  // Tabla productos
  let totalAmount = 0;
  const productData = Array.from(nombres).map((_, i) => {
    const precio = parseInt(precios[i].value.replace(/\./g, '')) || 0;
    const cantidad = parseInt(cantidades[i].value) || 0;
    totalAmount += precio * cantidad;
    return [
      nombres[i].value || '-',
      `Gs. ${formatearNumero(precio)}`,
      cantidad,
      observaciones[i].value || ''
    ];
  });

  doc.autoTable({
    head: [['Producto', 'Precio', 'Cantidad', 'Observaciones']],
    body: productData,
    startY: 40,
    styles: { halign: 'center' },
    headStyles: { fillColor: [52, 152, 219], textColor: 255, fontStyle: 'bold' },
    bodyStyles: { fillColor: [236, 240, 241] }
  });

  // Total
  const totalY = doc.lastAutoTable.finalY + 10;
  doc.setFontSize(12);
  doc.setFillColor(46, 204, 113);
  doc.setTextColor(255, 255, 255);
  doc.rect(14, totalY, 72, 9, 'F');
  doc.text(`Total: Gs. ${formatearNumero(totalAmount)}`, 17, totalY + 6);

  // Mensaje
  doc.setFontSize(10);
  doc.setTextColor(0, 0, 0);
  const mensajeY = totalY + 18;
  doc.text("Gracias por confiar en nosotros. Estoy a disposición para cualquier duda o consulta.", 14, mensajeY);
  doc.text("Asesor: Junior Enciso", 14, mensajeY + 6);

  // ===== Firma dinámica (firma encima de la línea y ambas atadas) =====
const margen = 20;               // margen derecho
const gapSigLinea = 2;           // espacio entre la firma y la línea (mm)
const espacioDespuesTotal = 24;  // distancia desde la banda verde al bloque firma

// base por contenido (debajo del total y del mensaje)
const baseDespuesTabla   = totalY + espacioDespuesTotal;
const baseDespuesMensaje = mensajeY + 12;
let firmaTopPropuesta = Math.max(baseDespuesTabla, baseDespuesMensaje);

// tamaño final de la firma (máx 55x22 mm)
let fw = 55, fh = 22;
if (firmaPNG) {
  const im = new Image();
  im.src = firmaPNG;
  await im.decode();
  const r = Math.min(55 / im.width, 22 / im.height);
  fw = im.width * r;
  fh = im.height * r;
}

// Dibuja firma + línea usando la MISMA X y MISMO ancho (queda siempre alineado)
function dibujarBloqueFirma(pageW, pageH, startY) {
  // anclamos a la derecha
  const firmaX = pageW - fw - margen;
  const firmaY = startY;
  const lineY  = firmaY + fh + gapSigLinea;

  if (firmaPNG) {
    doc.addImage(firmaPNG, 'PNG', firmaX, firmaY, fw, fh, undefined, 'FAST');
  }

  // línea exactamente bajo la firma (misma X y mismo ancho)
  const lineStartX = firmaX;
  const lineEndX   = firmaX + fw;
  doc.setDrawColor(0);
  doc.line(lineStartX, lineY, lineEndX, lineY);

  // textos bajo la línea
  doc.setFontSize(9);
  doc.text("Firma y Aclaración (Vendedor)", lineStartX + fw / 2, lineY + 5, { align: "center" });
  doc.text(`SHOW S.A. – R.U.C.: ${RUC_EMPRESA}`, lineEndX, lineY + 11, { align: "right" });
}

// ¿Cabe en esta página?
const startY = firmaTopPropuesta;
const alturaBloque = fh + gapSigLinea + 11 + 6; // firma + gap + textos
const cabe = (startY + alturaBloque) <= (pageH - 20);

if (cabe) {
  dibujarBloqueFirma(pageW, pageH, startY);
} else {
  // nueva página: mismo comportamiento
  doc.addPage();
  const nW = doc.internal.pageSize.getWidth();
  const nH = doc.internal.pageSize.getHeight();
  dibujarBloqueFirma(nW, nH, 20);
}
// ===== Fin firma dinámica =====


  // Guardar
  doc.save(`presupuesto_${nombre.replace(/\s+/g, '_')}_${Date.now()}.pdf`);
  const msg = document.getElementById("mensajeFinal");
  if (msg) msg.textContent = "¡Presupuesto generado con éxito!";
}

// Exponer al DOM
window.agregarProducto = agregarProducto;
window.generarPDF = generarPDF;

// Spanish dictionary (served at /es). Human-authored ES (Spain), professional
// procurement terminology: licitación, adjudicación, contrato, pliego,
// licitador, CPV. Same key tree and {placeholders} as en.ts (parity is
// enforced by test/unit/web.locales.test.ts).
//
// REVIEW FLAGS (slice S1.6 — for human review before shipping):
//   - trust.privacy / trust.terms are legal copy: Spanish phrasing needs
//     domain validation (GDPR/legal, payments).
//   - trust.security and status wording ("no SLA claim") mirrors the EN
//     intent; confirm the tone matches the Spanish product voice.
//   - "No consta" is the Spain procurement idiom for "not reported"; keep it.
//   - Prices keep currency symbols and decimals as the EN copy (EUR/USD per
//     rail) — only the surrounding text is translated.
import type { Locale } from './types.js';

export const es: Locale = {
  nav: {
    skipToContent: 'Saltar al contenido',
    navLabel: 'Principal',
    brand: 'EU Tenders AI',
    home: 'Inicio',
    useCases: 'Casos de uso',
    coverageAndMethodology: 'Cobertura y metodología',
    pricing: 'Precios',
    docs: 'Documentación',
    mcp: 'MCP',
    radar: 'Radar',
    developers: 'Desarrolladores',
    toggleMenu: 'Alternar menú',
    requestDemo: 'Empieza gratis',
  },
  home: {
    title: 'Contratos públicos de software que se relicitan',
    metaDescription:
      'Radar de renovaciones de software e IT (CPV 48 y 72). TED cubre la UE por encima del umbral. La cobertura bajo umbral sigue el índice en vivo. Empieza gratis.',
    heroEyebrow: 'Pymes europeas de software, IT y ciberseguridad',
    heroEyebrowTag: 'Evidencia, no una suposición',
    heroTitle: 'Prepara la relicitación antes de que salga el anuncio',
    heroSubtitle:
      'EU Tenders AI indica a las pymes europeas de software, IT y ciberseguridad qué contratos públicos se van a volver a licitar, quién los tiene hoy y cuándo moverte. {coverage}',
    heroCtas: { demo: 'Empieza gratis', sample: 'Ver el radar (muestra)' },
    heroCaption:
      'Radar semanal por email en unos dos minutos. Sin tarjeta. La tabla es una muestra real del índice, no un ejemplo inventado.',
    checkoutReturn: {
      planTitle: 'Gracias. Estamos activando tu plan',
      planBody:
        'Recibirás una confirmación en el correo que usaste al pagar, y el radar semanal llegará a esa misma dirección. No tienes que configurar nada.',
      planCta: 'Ver el radar',
      creditsTitle: 'Gracias. Estamos añadiendo tus créditos',
      creditsBody:
        'Si es tu primera compra, tu API key va en camino al correo que usaste al pagar. Si no, sigue usando la que tienes. Consulta tu saldo con <code>GET /v1/billing</code>.',
      creditsCta: 'Leer la documentación',
      help: '¿No te llegó nada en 10 minutos? Escribe a <a href="mailto:{email}">{email}</a>.',
    },
    evidenceCard: {
      aria: 'Una fila etiquetada del índice en vivo',
      title: 'Una fila etiquetada del índice en vivo',
      stamp: 'Trazabilidad',
      loading: 'Cargando…',
      empty: 'Ahora mismo el índice no tiene una fila de muestra. No hemos inventado datos.',
      error: 'No se ha podido cargar la fila de muestra.',
      retry: 'Reintentar',
      notReported: 'No consta',
      sourceStamp: 'Estado de la muestra del índice',
      upstream: 'Abrir la fuente',
    },
    renewalTable: {
      title: 'Contratos que vencen en 6 a 12 meses',
      intro: 'Quién los tiene hoy y por cuánto, con la evidencia de cada señal de renovación.',
      methodologySummary: 'Cómo lo calculamos',
      methodologyDetails:
        'Son contratos de software e IT (CPV 48 y 72) que vencen en 6 a 12 meses, del más próximo al más lejano, con una fila por procedimiento. Los de menos de 15.000 € o de menos de 6 meses no entran cuando la fuente lo indica. Una fecha de fin marcada como Estimada se calcula con la duración del contrato o, en un acuerdo marco, con el límite de 48 meses. Si la fuente dice que el contrato admite prórrogas, lo indicamos bajo la fecha de fin; la fecha máxima es un cálculo y solo aparece cuando el anuncio indica la duración. Si no aparece nada, la fuente no lo informa. La confianza es alta, media o baja; baja es una estimación a partir de poca evidencia, no una probabilidad. Si la fuente no trae un dato, o el importe es cero o negativo, la celda dice No consta. Un importe de acuerdo marco es un techo.',
      loading: 'Cargando la muestra del índice…',
      empty:
        'El índice no tiene ahora mismo señales de renovación de software o servicios TI en esta ventana. No hemos inventado filas.',
      emptyCta: 'Recibe el radar cuando aparezcan señales de tu CPV',
      lastIngestion: 'Última ingesta: {date}',
      lastIngestionUnknown: 'Última ingesta: No consta',
      coverageLine: '{coverage}',
      historicalLabel: 'Ejemplo histórico etiquetado (no es una señal en vivo)',
      historicalTitle: 'Programa RETECH de gemelos digitales (CPV 72000000)',
      historicalBuyer: 'Junta de Comunidades de Castilla-La Mancha',
      historicalHolder: 'BTO Consultora Digital, S.L.',
      historicalValue: '2.890.021,62 EUR',
      historicalWindow: 'Adjudicación publicada el 14 oct 2024',
      historicalNote:
        'Anuncio TED 618052-2024 — adjudicación real publicada en ted.europa.eu. Sirve para mostrar la anatomía de una fila; no es una predicción de relicitación.',
      error: 'No se ha podido cargar la muestra del índice.',
      retry: 'Reintentar',
      sampleNote: 'Muestra pública, hasta 8 filas. El radar de pago es el listado completo de tu CPV y tu zona.',
      notReported: 'No consta',
      openRadar: 'Abrir el radar con filtros',
      countMid: 'de',
      estimated: 'Estimada',
      extensionUntil: 'Prorrogable hasta el',
      extensionYes: 'Prorrogable',
      extensionMax: 'máx.',
      extensionNone: 'Sin prórrogas',
      awards: 'adjudicaciones en este procedimiento',
      more: 'más',
      headers: {
        contract: 'Contrato',
        buyer: 'Órgano de contratación',
        holder: 'Adjudicatario',
        value: 'Importe',
        window: 'Ventana',
        end: 'Fin del contrato',
        confidence: 'Confianza',
        source: 'Fuente',
        calculation: 'Cálculo',
      },
      signals: {
        duration: 'Fin de contrato',
        framework: 'Fin de acuerdo marco',
        recurrence: 'Patrón de adjudicaciones',
      },
      confidence: { low: 'Baja · estimación', medium: 'Media', high: 'Alta' },
    },
    evidencePromise: {
      title: 'Trazabilidad: cada alerta cita su fuente y su cálculo',
      body: 'Cada fila nombra su fuente — TED, PLACSP o un portal nacional bajo umbral — y la regla guardada con la señal (fecha de fin, tope del acuerdo marco o hueco entre adjudicaciones anteriores). No hay texto generado ni una puntuación que no podamos enseñar. Las fechas que no vienen en la fuente quedan en No consta. Si la fuente publica un enlace, puedes abrir el anuncio de origen.',
    },
    plansIntro: {
      title: 'Planes',
      body: 'Precios sin IVA. El acceso a la API de pago por llamada sigue disponible para quien integre, en su propia página.',
    },
    signupExtra: {
      cpvLabel: 'CPV con el que vendes',
      regionLabel: 'Región o país (opcional)',
      cpvIt: '72 — servicios de TI, incluida la ciberseguridad',
      cpvSoftware: '48 — paquetes de software',
      cpvBoth: '48 y 72',
      regionPlaceholder: 'ES61',
      regionAny: 'Cualquier región o país de la UE',
      regionGroupSpain: 'España — comunidades',
      regionGroupEu: 'Resto de la UE — países',
      regionNote: '{coverage} Elige una región o país para tu radar.',
      successOutside: 'Listo. Guardamos {email} para el radar semanal (CPV {cpv}, {region}). Próximo envío previsto: {date}.',
      pending: 'Guardando el email…',
      error: 'Revisa el email e inténtalo de nuevo.',
      emailError: 'Introduce un email de trabajo válido.',
      regionError: 'Elige una región o país de la lista.',
      networkError: 'No hay conexión con el servidor. Inténtalo de nuevo.',
      rateLimitError: 'Demasiadas solicitudes. Espera un minuto e inténtalo otra vez.',
    },
    builtOn: 'Construido sobre fuentes primarias',
    trustStrip: {
      eu: { kicker: 'UE — TED', label: 'Tenders Electronic Daily' },
      es: {
        kicker: 'ES — PLACSP',
        label: 'Contratos de España',
        labelActive: 'Activo',
        labelSoon: 'Próximamente',
      },
      dates: { kicker: 'Fechas', label: 'No consta cuando se desconoce' },
      openSource: { kicker: 'Código abierto', label: 'MIT — auditable' },
      status: { kicker: 'Estado', label: 'Última ingesta' },
    },
    ctaDemo: {
      title: 'Recibe tu radar semanal',
      body: 'Un resumen semanal de 5 renovaciones de tu CPV y tu zona. Sin tarjeta.',
      privacyLine:
        'Conservamos el email mientras la solicitud es nueva; tras el contacto se purga a los 180 días. <a href="/es/privacy">Privacidad</a>.',
      emailLabel: 'Email de trabajo',
      emailPlaceholder: 'nombre@empresa.com',
      submit: 'Recibir mi radar semanal',
      success: 'Alta recibida. Te escribiremos por email; no se ha reservado ninguna reunión y no se ha cobrado ninguna tarjeta.',
      successDetail:
        'Listo. Guardamos {email} para el radar semanal (CPV {cpv}). Próximo envío previsto: {date}.',
      noscript: 'Escribe a <a href="mailto:{email}">{email}</a> para empezar el radar gratuito.',
    },
    usecases: {
      title: 'Casos de uso',
      cards: {
        'tender-intelligence': {
          title: 'Inteligencia de licitaciones',
          desc: 'Encuentra licitaciones recientes y quién las ganó, con evidencia.',
        },
        'company-research': {
          title: 'Estudio de proveedores',
          desc: 'Historial y oportunidades en vivo que encajan con la empresa.',
        },
        'buyer-intelligence': {
          title: 'Inteligencia de compradores',
          desc: 'Actividad, concentración de proveedores, recurrencia.',
        },
        'renewals-forecasting': {
          title: 'Previsión de renovaciones',
          desc: 'Qué contratos se volverán a licitar, con evidencia.',
        },
      },
    },
    pricing: {
      title: 'Precios',
      introCreem:
        'Paga por llamada con tarjeta — sin registro, máquina a máquina. Compra packs de créditos prepagos en Creem (Merchant of Record) o suscríbete al Radar. Empieza en <a href="/v1/pricing">GET /v1/pricing</a>.',
      intro:
        'Paga por llamada con tarjeta — sin suscripciones, sin registro, máquina a máquina. Compra packs de créditos prepagos con Creem. Empieza en <a href="/v1/pricing">GET /v1/pricing</a> para ver la escalera completa.',
      cards: {
        monthly: {
          plan: 'Plan mensual',
          amountN: '€{creemPrice}',
          amountU: 'al mes',
          desc: 'Suscripción mensual al Radar (email semanal y herramientas para personas), con la cuenta activa durante el período pagado. Los créditos para llamar a la API se compran aparte con packs prepagos por tarjeta. Creem gestiona el pago; EU Tenders AI nunca ve un número de tarjeta.',
          tag: 'POST /v1/creem/checkout',
        },
        research: {
          plan: 'Informe de investigación',
          amountN: '${researchPrice}',
          amountU: 'por llamada',
          desc: 'Una llamada de pago convierte un tema en un informe de investigación determinista con evidencia. SIN LLM, totalmente auditable.',
          tag: 'POST /v1/research',
        },
        core: {
          plan: 'Endpoints principales',
          amountN: 'desde $0,02',
          amountU: 'por llamada',
          desc: 'Datos de contratos, señales de renovación, perfiles de compradores y proveedores: cada fila lleva su evidencia.',
          tag: 'GET /v1/search',
        },
        credits: {
          plan: 'Créditos',
          amountN: '$5–$25',
          amountU: 'paquetes',
          desc: 'Créditos prepagos de $5 a $25 pagados con tarjeta a través de Creem. Sin suscripción; cada llamada a la API descuenta tu saldo.',
          tag: 'Prepago',
        },
      },
      note: 'Precios transparentes por llamada: mira la escalera completa en <a href="/v1/pricing">GET /v1/pricing</a>.',
    },
    coverage: {
      title: 'Cobertura y metodología',
      body: '{coverage} Consulta <a href="/es/data">el alcance de fuentes y la metodología</a> para ver las fuentes activadas, los rangos de fechas y la última ingesta con éxito. Cada hallazgo lleva una referencia de fuente y un enlace al origen cuando se conoce.',
      dataLinks:
        '<a href="/es/data/spain">España (PLACSP)</a> · <a href="/es/data/eu">UE (TED)</a> · <a href="/es/data">Resumen de datos</a> · <a href="/es/glossary">Glosario</a> · <a href="/es/guides/prioritize-public-it-renewals">Cómo priorizar renovaciones IT</a>',
    },
    developers: {
      title: 'Para desarrolladores',
      body: 'REST de pago + MCP por HTTP en streaming. Empieza en <a href="/llms.txt">/llms.txt</a> → <a href="/openapi.json">/openapi.json</a> → <a href="/v1/pricing">/v1/pricing</a>.',
    },
    faq: {
      title: 'Preguntas frecuentes',
      items: {
        whatRelicitaDoes: {
          question: '¿Qué me ayuda a decidir EU Tenders AI?',
          answer:
            'Dónde enfocar a continuación: qué contratos públicos de software y ciberseguridad se acercan a una nueva licitación, quién los tiene hoy y cuándo la ventana de preparación sigue abierta — con la evidencia de cada fila.',
        },
        renewalSignal: {
          question: '¿Qué es una señal de renovación?',
          answer:
            'Una heurística determinista sobre adjudicaciones históricas y fechas de contrato (fin de duración, tope de acuerdo marco o cadencia del órgano). Es una ventana respaldada por evidencia para prepararte — no la fecha oficial de publicación de la licitación.',
        },
        tedVsPlacsp: {
          question: '¿Qué fuentes usa el radar de renovaciones?',
          answer:
            '{coverage} Los recuentos, rangos indexados y la última ingesta están en <a href="/es/status">estado</a>. Cada fila nombra su fuente y enlaza al origen cuando se conoce la URL del anuncio.',
        },
        confidenceHonesty: {
          question: '¿La confianza es una probabilidad?',
          answer:
            'No. La confianza es la fuerza de la evidencia (<code>low</code>, <code>medium</code> o <code>high</code>), nunca una probabilidad calibrada. Los valores desconocidos en la fuente quedan en null / No consta — EU Tenders AI no inventa fechas, importes ni adjudicatarios.',
        },
        accountSubscription: {
          question: '¿Necesito una cuenta o una suscripción?',
          answerCreem:
            'No necesitas crear una cuenta para pagar por llamada — sin registro. Compra un pack de créditos con tarjeta en Creem vía <code>POST /v1/creem/checkout</code>: tu clave de API se envía por email tras el pago, marcada <code>kind=creem</code>, y cada llamada descuenta tu saldo. ¿Prefieres un plan? Las suscripciones Radar/Pro/Team también se pagan con Creem y son independientes de los créditos de API.',
          answer: 'No. EU Tenders AI es de pago por llamada — sin registro, sin asientos, sin suscripciones.',
        },
        creditsAndKeys: {
          question: '¿Cómo funcionan los créditos o las claves de cliente?',
          answer:
            'Compra packs prepagos de $5, $10 o $25 con tarjeta a través de Creem (<code>POST /v1/creem/checkout</code> con tu email y el pack). Tras el pago recibirás tu clave de API por email y podrás enviarla como cabecera <code>x-client-key</code> en cada llamada de pago para pagar desde tu saldo. Consulta tu saldo en <code>GET /v1/billing</code> con esa misma clave. Guarda bien la clave: es el único identificador de tu saldo y, si se pierde, el saldo no se puede recuperar actualmente.',
        },
        usdcWallet: {
          question: '¿Puedo pagar sin cripto ni cartera?',
          answer:
            'Sí. Todos los pagos —suscripciones y packs de créditos prepagos para la API— se hacen con tarjeta a través de Creem (Merchant of Record); EU Tenders AI nunca ve ni almacena tu número de tarjeta. No necesitas cripto ni cartera.',
        },
        demoRetention: {
          question: '¿Cuánto tiempo conserváis los emails de demo?',
          answer:
            'Los emails de demo se conservan mientras la solicitud es nueva; cuando un lead pasa a contactado, usado, pagado o perdido, se purga a los <strong>180 días</strong>.',
        },
      },
    },
    connect: {
      title: 'Conectable ahora mismo.',
      body: 'Apunta un cliente MCP a <code>{mcpEndpoint}</code> y prueba la demo gratuita antes de pagar.',
      docsLink: 'Leer la documentación',
      sampleLink: 'GET /v1/demo',
    },
    heroVisual: {
      aria: 'Diagrama del horizonte de renovaciones públicas que muestra contratos activos entrando en la ventana de preparación de 12 meses antes de la publicación de la licitación',
      axisStart: '12 meses antes',
      axisMid: '6 meses antes',
      axisWindow: 'Ventana clave',
      axisTender: 'Publicación',
      windowLabel: 'Horizonte TED (índice UE)',
      frameworkLabel: 'Fin de acuerdo marco',
    },
    workflow: {
      kicker: 'Cómo decides dónde enfocar',
      title: 'De señal a oferta en tres pasos',
      intro:
        'Sin ruido de portales. EU Tenders AI filtra los contratos públicos de software e IT para mostrar qué cuentas conviene preparar hoy. {coverage}',
      steps: [
        {
          num: '01',
          title: 'Detecta renovaciones antes de la publicación',
          body: 'Identifica contratos activos de software, IT y ciberseguridad que se acercan al fin de duración, tope de acuerdo marco o cadencia histórica del órgano.',
        },
        {
          num: '02',
          title: 'Verifica adjudicatario, importe y regla',
          body: 'Comprueba quién tiene el contrato hoy, el importe publicado, la ventana abierta y el anuncio de origen detrás de cada fila.',
        },
        {
          num: '03',
          title: 'Activa a tu equipo o conecta tus agentes',
          body: 'Recibe un radar semanal por CPV y zona, o consulta la misma evidencia estructurada mediante REST y MCP.',
        },
      ],
    },
    apiGateway: {
      kicker: 'Para ingeniería y agentes IA',
      title: 'API REST y servidor MCP para tu equipo o tus agentes',
      body: 'Cada licitación, historial de proveedor, perfil de comprador y señal de renovación está disponible en JSON tipado con nulos explícitos y enlace al origen, listo para herramientas internas o flujos automatizados.',
      primaryCta: 'Explorar API y MCP',
      secondaryCta: 'Leer documentación',
      mcpLabel: '11 herramientas MCP · HTTP en streaming',
      endpointsLabel: 'Superficies de descubrimiento',
    },
    apiInline: '¿Integras con agentes? REST + MCP →',
    stickyAlta: 'Recibir mi radar',
  },
  usecases: {
    title: 'Casos de uso',
    metaTitle: 'Casos de uso de licitaciones y renovaciones',
    metaDescription:
      'Buscar licitaciones, estudiar un proveedor, leer un órgano de contratación o anticipar una renovación, con el endpoint y el coste de cada misión.',
    intro:
      'Misiones concretas de agente, los endpoints exactos y las herramientas MCP que las resuelven, su coste y cómo es una respuesta real. Cada ejemplo es una muestra etiquetada: los agentes reciben las mismas formas tras pagar por llamada.',
    freeTitle: 'Primera vista gratuita',
    freeBody:
      'Valida los datos antes de pagar: <a href="/v1/demo">GET /v1/demo</a> devuelve una muestra etiquetada de la licitación y la señal de renovación más recientes, sin coste.',
    detail: {
      toolsTitle: 'Herramientas',
      exampleTitle: 'Ejemplo de respuesta (muestra etiquetada)',
      honestyTitle: 'Nota de honestidad',
      allUseCases: 'todos los casos de uso',
    },
  },
  usecaseDetail: {
    'tender-intelligence': {
      title: 'Inteligencia de licitaciones — encuentra licitaciones recientes y quién ganó',
      metaTitle: 'Licitaciones recientes y quién las ganó',
      metaDescription:
        'Busca licitaciones y adjudicaciones recientes por tema, comprador e importe, con la evidencia de cada fila.',
      problem:
        'Un agente necesita actividad de contratación reciente sobre un tema: qué licitaciones se publicaron o adjudicaron, por quién, por cuánto y con qué evidencia.',
      tools:
        '<code>GET /v1/search</code> ($0,02/llamada) para filas compactas, <code>GET /v1/tenders/:id</code> ($0,02/llamada) para el detalle completo de licitación y adjudicación. MCP: <code>search_tenders</code>, <code>get_tender</code>.',
      honestNote:
        'Cada fila expone meta.provenance (source + source_ref + url del origen). Los nulos nunca se inventan.',
    },
    'company-research': {
      title: 'Estudio de proveedores — historial y oportunidades en vivo',
      metaTitle: 'Historial de proveedores públicos',
      metaDescription:
        'Adjudicaciones, CPV y compradores de un proveedor, más las licitaciones que encajan con su perfil.',
      problem:
        'Un agente que evalúa a un proveedor necesita las adjudicaciones ganadas, el valor total adjudicado, los principales CPV y compradores, además de las licitaciones que encajan con ese perfil ahora mismo.',
      tools:
        '<code>GET /v1/companies/:id</code> ($0,05), <code>GET /v1/companies/:id/awards</code> ($0,05), <code>GET /v1/companies/:id/opportunities</code> ($0,10). MCP: <code>get_company</code>, <code>get_company_awards</code>, <code>get_company_opportunities</code>.',
      honestNote:
        'La identidad de la empresa es un multicruce de fuentes (NIF + alias + identificadores de fuente); los agregados se calculan solo sobre el histórico indexado y cada respuesta expone meta.provenance.',
    },
    'buyer-intelligence': {
      title: 'Inteligencia de compradores — actividad, concentración, recurrencia',
      metaTitle: 'Actividad de órganos de contratación',
      metaDescription:
        'Historial de adjudicaciones, concentración de proveedores y recurrencia por CPV de un comprador público.',
      problem:
        'Un agente necesita un perfil de comprador: historial de adjudicaciones, concentración de proveedores (cuota del proveedor principal) y recurrencia por CPV para cronometrar el contacto.',
      tools: '<code>GET /v1/buyers/:id/history</code> ($0,05/llamada). MCP: <code>get_buyer_history</code>.',
      honestNote:
        'La concentración y la recurrencia se derivan de las adjudicaciones indexadas; los históricos pequeños pueden mostrar una concentración de 1,0: lee los recuentos junto con los ratios. Cada respuesta expone meta.provenance.',
    },
    'renewals-forecasting': {
      title: 'Previsión de renovaciones — qué contratos se volverán a licitar',
      metaTitle: 'Contratos que se vuelven a licitar',
      metaDescription:
        'Señales de renovación con ventana, confianza y evidencia. Son estimaciones, no una fecha oficial de licitación.',
      problem:
        'Un agente que busca cartera quiere contratos y acuerdos marco que probablemente se vuelvan a licitar en una ventana, con evidencia por señal.',
      tools:
        '<code>GET /v1/renewals?window_months=12</code> ($0,25/llamada) o <code>POST /v1/research</code> ($0,50/llamada) para un informe completo. MCP: <code>get_renewals</code>, <code>research</code>.',
      honestNote:
        'Las señales son una heurística determinista sobre adjudicaciones y fechas históricas, con confianza baja|media|alta — nunca una estimación de probabilidad. Cada señal expone su evidencia completa en basis, y el sobre lleva meta.provenance.',
    },
  },
  data: {
    overview: {
      h1: 'Datos',
      metaTitle: 'Datos TED, PLACSP y nacionales de contratación',
      metaDescription:
        'Qué indexa EU Tenders AI de TED, PLACSP y portales nacionales seleccionados, cómo validarlo antes de pagar y dónde está la evidencia de cada fila.',
      intro:
        '{coverage} Qué indexa ahora EU Tenders AI, de dónde procede y cómo pueden validarlo los agentes antes de pagar. Los recuentos se actualizan en cada ingesta: son hechos operativos, no proyecciones.',
      bullets: [
        '<strong>Registros actuales y rangos indexados</strong> se devuelven desde los metadatos en vivo de la fuente; no se hace ninguna afirmación fija de cobertura.',
        '<strong>TED</strong> (Tenders Electronic Daily) — fuente europea principal de anuncios de adjudicación, en vivo por defecto. La cosecha en vivo cubre compradores TED de toda la UE: <a href="/es/data/eu">página de datos TED</a>.',
        '<strong>PLACSP</strong> — fuente nacional española opcional (refs <code>2026/CONTRAT/…</code>) cuando la ingesta de PLACSP está activada: <a href="/es/data/spain">página de datos de España</a>.',
        '<strong>Fuentes nacionales bajo umbral</strong> — solo CPV 48 y 72, y solo cuando la ingesta nacional está activada y el índice en vivo tiene registros. Hay adaptadores para Alemania, Francia, Países Bajos, Polonia, Letonia, Grecia y Portugal. {coverage} Un anuncio que también aparece en TED se conserva una sola vez. Italia y el resto de portales nacionales de la UE: no indexados.',
      ],
      detail: `
<h2>Contrato de procedencia</h2>
<p>Cada fila de pago devuelve <code>meta.provenance</code> como <code>{ source, source_ref, url }</code>. <code>source</code> nombra el sistema de origen (TED, PLACSP o un código nacional como <code>de</code> o <code>fr</code>). <code>source_ref</code> es el identificador de publicación. <code>url</code> es el enlace al anuncio de origen cuando se conoce. Los campos ausentes siguen siendo nulos y se muestran como <strong>No consta</strong> en HTML: EU Tenders AI nunca inventa compradores, importes ni fechas.</p>
<h2>Cómo citar una fila</h2>
<p>Prefiere citar el patrón de URL de origen más la tríada local de procedencia. Los anuncios TED tienen la forma <code>https://ted.europa.eu/udl?uri=TED:NOTICE:…</code>. Las refs PLACSP tienen la forma <code>2026/CONTRAT/000064</code> en contrataciondelestado.es cuando la ingestión de España está activada. Hay muestras etiquetadas gratis en <a href="/v1/demo">GET /v1/demo</a> antes de cualquier pago.</p>
<h2>Renovaciones y confianza</h2>
<p>Las ventanas de renovación son heurísticas deterministas sobre adjudicaciones históricas. La confianza es la fuerza de la evidencia (<code>low</code> | <code>medium</code> | <code>high</code>), no una probabilidad. Consulta la <a href="/es/methodology">metodología</a> para las definiciones citables que deben reutilizar agentes y revisores.</p>`,
      accessTitle: 'Acceso',
      accessBody:
        'Gratis: <a href="/v1/demo">GET /v1/demo</a> (muestra etiquetada), <a href="/v1/pricing">escalera de precios</a>, <a href="/llms.txt">/llms.txt</a>, <a href="/openapi.json">OpenAPI</a>. De pago: cada fila devuelve <code>meta.provenance</code> (source + source_ref + url del origen); los nulos nunca se inventan.',
    },
    spain: {
      h1: 'Datos — España (PLACSP)',
      metaTitle: 'Contratos públicos de España (PLACSP)',
      metaDescription:
        'Adjudicaciones del sector público español ingeridas de PLACSP: comprador, adjudicatario, CPV e importe.',
      intro:
        'Contratos del sector público español ingeridos de PLACSP cuando está activado. Las referencias de publicación tienen el formato <code>2026/CONTRAT/000064</code>.',
      bullets: [
        '<strong>Cobertura</strong> — adjudicaciones con comprador, adjudicatario, códigos CPV, importes y referencias de publicación; entidades del sector público español (ayuntamientos, gobiernos autonómicos, organismos).',
        '<strong>Ejemplos de filas</strong> — adjudicación de la Alcaldía del Ayuntamiento de Oleiros a APDTIC PROFESIONALES S.L. (ref <code>2026/CONTRAT/000064</code>); adjudicación de la Dirección General de IBERMUTUA a Mnemo Evolution &amp; Integration Services, S.A.',
        '<strong>Consulta</strong> — <code>GET /v1/search?q=…&amp;type=award</code>, <code>GET /v1/companies/:id</code>, <code>GET /v1/buyers/:id/history</code>, <code>GET /v1/renewals</code>.',
      ],
      detail: `
<h2>Procedencia de las filas PLACSP</h2>
<p>Cuando la ingestión de España está activada, cada adjudicación lleva <code>meta.provenance</code> con <code>source</code> PLACSP, un <code>source_ref</code> como <code>2026/CONTRAT/000064</code> y una <code>url</code> de origen en contrataciondelestado.es cuando existe. Si un valor faltaba en el anuncio de origen, la API devuelve null y la UI HTML muestra <strong>No consta</strong>.</p>
<h2>Lo que esta página no afirma</h2>
<p>EU Tenders AI no inventa un porcentaje de cobertura nacional ni un recuento fijo de contratos españoles. Los rangos indexados y la frescura son metadatos operativos del índice en vivo. Valida las formas con <a href="/v1/demo">GET /v1/demo</a> y lee las reglas de honestidad compartidas en la <a href="/es/methodology">metodología</a>.</p>
<h2>Uso en renovaciones</h2>
<p>Las adjudicaciones españolas pueden alimentar las heurísticas de duración, marco y recurrencia igual que las de TED. La confianza sigue siendo fuerza de la evidencia en <code>low|medium|high</code>, nunca una probabilidad de adjudicación o de volver a ganar.</p>`,
      overviewLink: 'resumen de datos',
    },
    eu: {
      h1: 'Datos — UE (TED)',
      metaTitle: 'Licitaciones de la UE en TED',
      metaDescription: 'Anuncios de adjudicación de la Unión Europea ingeridos de TED, con enlace al anuncio original.',
      intro:
        'Anuncios de adjudicación de contratación pública de la UE ingeridos de TED (Tenders Electronic Daily). La evidencia enlaza con el anuncio original (<code>ted.europa.eu/udl?uri=TED:NOTICE:…</code>).',
      bullets: [
        '<strong>Cobertura</strong> — anuncios TED con número de publicación, comprador, adjudicatario, CPV, importes e indicadores de acuerdo marco, más anuncios de licitación abiertos <code>cn-standard</code> con plazo de presentación. Las filas incluyen <code>deadline</code>, <code>notice_type</code> y <code>status</code>; usa <code>type=tender</code> con <code>deadline_from</code>/<code>deadline_to</code> para prospectar licitaciones abiertas. Los recuentos operativos están en <a href="/es/status">estado</a> y <a href="/es/data">datos</a>.',
        '<strong>Señales de renovación</strong> — las señales de vencimiento de duración, vencimiento de marco y recurrencia se derivan de adjudicaciones históricas (heurística determinista, confianza baja|media|alta).',
        '<strong>Consulta</strong> — <code>GET /v1/search</code>, <code>GET /v1/tenders/:id</code>, <code>POST /v1/research</code> (informe de tema), <code>GET /v1/renewals</code>.',
      ],
      detail: `
<h2>Procedencia de las filas TED</h2>
<p>Cada fila respaldada por TED expone <code>meta.provenance</code> con <code>source</code> TED, un <code>source_ref</code> de publicación y una <code>url</code> de origen con la forma <code>https://ted.europa.eu/udl?uri=TED:NOTICE:…</code> cuando se conoce. EU Tenders AI no reescribe el texto del anuncio de origen: indexa campos estructurados y enlaza de vuelta.</p>
<h2>Guía de citación</h2>
<p>Al citar EU Tenders AI en un motor de respuestas o un informe, cita la URL del anuncio TED más la tríada local de procedencia. Si falta un campo, déjalo como <strong>No consta</strong> en lugar de adivinar. Hay sobres de muestra gratis en <a href="/v1/demo">GET /v1/demo</a>.</p>
<h2>Renovaciones a partir del historial TED</h2>
<p>Las señales de vencimiento de duración, de marco y de recurrencia son heurísticas deterministas sobre adjudicaciones históricas. La confianza es solo fuerza de la evidencia. Las definiciones completas están en la <a href="/es/methodology">metodología</a>; las reglas de honestidad de cobertura, en el <a href="/es/data">resumen de datos</a>.</p>`,
      overviewLink: 'resumen de datos',
    },
  },
  pricing: {
    title: 'Precios',
    metaTitle: 'Radar de renovaciones desde 39 € + IVA al mes',
    metaDescription:
      'Planes Gratis, Radar (39 € + IVA/mes), Pro (99 € + IVA) y Team (199 € + IVA) para anticipar qué contratos públicos de software y ciberseguridad se relicitan.',
    intro:
      'Precios por llamada en USD. Versión legible por máquina: <a href="/v1/pricing">/v1/pricing</a>. Modo de pago: <code>{paymentsMode}</code>. <code>POST /v1/research</code> cuesta <code>${researchPrice}</code> por llamada (configurable).',
    priceTable: { endpointHeader: 'Endpoint', priceHeader: 'Precio (USD / llamada)', freeTag: 'gratis' },
    demoFreeNote:
      '<code>GET /v1/demo</code> es gratuito: una muestra etiquetada de los datos de pago (licitación reciente + señal de renovación), para que los agentes validen la calidad antes de pagar.',
    creditsTitle: 'Créditos y facturación',
    creditsIntroCreem:
      'Paquetes de créditos prepagados de $5/$10/$25: una compra única con tarjeta a través de Creem. Tras el pago recibes tu clave de API por email; envía <code>x-client-key: &lt;tu clave&gt;</code> en cada llamada para pagar desde tu saldo.',
    creditsIntro:
      'Paquetes de créditos prepagados: una compra única, sin suscripción. Compra un paquete y luego paga cada llamada desde tu saldo enviando <code>x-client-key: &lt;tu clave&gt;</code> en la solicitud.',
    bundles: { bundleHeader: 'Paquete', priceHeader: 'Precio (USD)' },
    twoRails:
      'Todo se paga con tarjeta a través de Creem (Merchant of Record): los packs de créditos prepagos cubren las llamadas a la API y las suscripciones Radar/Pro/Team cubren el radar semanal. EU Tenders AI nunca ve los datos de tu tarjeta.',
    monthlyTitle: 'Suscripción mensual',
    monthlyBody:
      '<strong>Radar</strong>: el plan mensual público es <code>{radarMonthly}/mes + IVA</code> (390 € + IVA al año). El alta de pago usa <code>POST /v1/creem/checkout</code>. Tras el pago, Creem llama a <code>POST /v1/creem/webhook</code> (con firma verificada) y la cuenta queda marcada <code>kind=creem</code> durante el período pagado; cada renovación pagada lo extiende. La dirección entra en el radar semanal con el CPV y la región elegidos en el formulario. Los planes son independientes de los créditos de API: para llamadas compra un pack prepago con Creem.',
    buyLine:
      'Compra créditos con tarjeta: <code>POST /v1/creem/checkout</code> con <code>{"email":"tu@email.com","credits":"5"|"10"|"25"}</code> (o desde el formulario de esta página). Consulta el saldo: <code>GET /v1/billing</code> con la cabecera <code>x-client-key: &lt;tu clave&gt;</code>. MCP: <code>billing_purchase_credits</code> / <code>billing_get_balance</code>.',
    creditPack: {
      emailLabel: 'Email para el recibo y tu clave de API',
      emailPlaceholder: 'nombre@empresa.com',
      amountLabel: 'Pack de créditos',
      option5: 'Pack $5',
      option10: 'Pack $10',
      option25: 'Pack $25',
      submit: 'Comprar créditos con tarjeta',
      pending: 'Creando checkout seguro en Creem…',
      success: 'Checkout creado. Completa el pago en Creem; tu clave llegará por email.',
      error: 'No se pudo crear el checkout de Creem.',
      unavailable: 'La compra de créditos con tarjeta estará disponible al configurar los productos de Creem.',
      note: 'Pago único con tarjeta procesado por Creem. Los créditos no caducan y tu clave de API se envía por email.',
    },
    howPaymentTitle: 'Cómo funciona el pago',
    steps: [
      'Compra un pack de créditos ($5, $10 o $25) con tarjeta: <code>POST /v1/creem/checkout</code> con tu email y el pack elegido (también desde el formulario de esta página).',
      'Creem (Merchant of Record) procesa el pago y llama a <code>POST /v1/creem/webhook</code>; los créditos se acreditan y recibes tu clave de API por email.',
      'Llama a cualquier endpoint de pago con la cabecera <code>x-client-key: &lt;tu clave&gt;</code>; cada llamada descuenta el importe de tu saldo.',
      'Si no hay saldo suficiente, la API responde <code>402</code> con una pista para comprar más créditos con Creem. Consulta tu saldo en <code>GET /v1/billing</code>.',
    ],
  },
  trust: {
    about: {
      title: 'Acerca de',
      metaTitle: 'Acerca del servicio',
      metaDescription:
        'EU Tenders AI ayuda a pymes europeas de software, IT y ciber a decidir dónde enfocar la contratación pública. Servicio independiente, no una institución de la UE.',
      body: `<p>EU Tenders AI ayuda a las pymes europeas de software, IT y ciberseguridad a decidir qué contratos públicos preparar antes de que se reliciten. {coverage}</p>
<p>EU Tenders AI es un servicio independiente y no está afiliado a la Unión Europea ni a sus instituciones.</p>
<p>Preguntas: <a href="mailto:{email}">{email}</a>.</p>`,
    },
    methodology: {
      title: 'Metodología',
      metaTitle: 'Metodología de la señal de renovación',
      metaDescription:
        'Cómo EU Tenders AI calcula la ventana de renovación: heurística determinista, confianza como fuerza de la evidencia, sin probabilidades.',
      body: `
<h2>Qué es una señal de renovación</h2>
<p>Una señal de renovación es una heurística determinista sobre adjudicaciones públicas históricas. EU Tenders AI busca contratos cuya duración o acuerdo marco implica una ventana de nueva licitación que sigue abierta. Un patrón de adjudicaciones del órgano (<code>recurrence</code>) se etiqueta como cadencia del comprador, no como vencimiento de contrato. El resultado de producto es ayudar a un profesional a decidir dónde enfocar la siguiente actividad de contratación — no predecir una probabilidad de ganar.</p>
<h2>Heurísticas deterministas (no puntuaciones de aprendizaje automático)</h2>
<p>Las señales son reglas. <code>duration_expiry</code> y <code>framework_expiry</code> son señales de fin de contrato y van primero. <code>recurrence</code> es el mismo comprador adjudicando un CPV similar con cierta cadencia: los lotes de un mismo anuncio cuentan una vez, una mediana inferior a 90 días no emite señal, y un contrato cuyo fin queda años después de la ventana no se adjunta como titular a desplazar. Cada señal lleva un objeto <code>basis</code> con la regla que se activó y la referencia de licitación de origen cuando se conoce. Los importes cero o negativos quedan nulos. Un importe de acuerdo marco es un techo, no gasto registrado.</p>
<h2>Escala de confianza</h2>
<p>La confianza es la fuerza de la evidencia en una escala fija de tres valores: <strong>baja</strong> (low), <strong>media</strong> (medium) o <strong>alta</strong> (high). <em>No</em> es una probabilidad calibrada, una tasa de éxito ni un intervalo de previsión. Campos de origen escasos, fechas de fin ausentes o historial de recurrencia fino bajan la confianza. En las señales de fin de contrato, high exige términos positivos de prórroga; un texto que niega la prórroga no es evidencia de prórroga. En <code>recurrence</code>, high significa al menos tres anuncios fechados para ese órgano y división CPV. Las respuestas de la API lo declaran en <code>meta.methodology</code> y exponen <code>meta.confidence_scale</code> solo como <code>[low, medium, high]</code>.</p>
<h2>Procedencia y «No consta»</h2>
<p>Los sobres JSON de pago devuelven <code>meta.provenance</code> como <code>{ source, source_ref, url }</code>. Las tablas HTML muestran la misma tríada cuando existe. Cuando un campo faltaba en origen, EU Tenders AI escribe <strong>No consta</strong>: los nulos nunca se inventan como importes, compradores, titulares o fechas. Los patrones de URL de origen son <code>ted.europa.eu/udl?uri=TED:NOTICE:…</code> para TED y referencias PLACSP como <code>2026/CONTRAT/…</code> cuando la ingestión de España está activada. Las filas nacionales conservan la URL de origen almacenada cuando se conoce.</p>
<h2>Honestidad de cobertura</h2>
<p>Los recuentos de cobertura, los rangos de fechas indexados y la última ingestión correcta son hechos operativos del índice en vivo. {coverage} Esta página no inventa reivindicaciones de cobertura de todo el portal. Valida una muestra etiquetada con <a href="/v1/demo">GET /v1/demo</a> gratis antes de pagar; ver también <a href="/es/data">fuentes de datos</a> y <a href="/es/status">estado</a>.</p>`,
    },
    security: {
      title: 'Seguridad',
      metaTitle: 'Seguridad del acceso y de los leads',
      metaDescription: 'La clave de operador protege métricas y leads. La captura pública de la demo está limitada en tasa.',
      body: '<p>Las estadísticas de operador y los detalles de los leads requieren la clave de operador del lado del servidor. La captura pública de la demo está limitada en tasa y almacena solo un email normalizado, el canal, la URL de origen y las marcas de tiempo del ciclo de vida. EU Tenders AI no declara una certificación ni un SLA en esta página.</p>',
    },
    privacy: {
      title: 'Política de privacidad',
      metaTitle: 'Privacidad y conservación de datos',
      metaDescription:
        'Qué datos personales trata EU Tenders AI, cuánto tiempo se conservan los emails de demo y cómo pedir su supresión.',
      body: `
<h2>Qué datos conserva EU Tenders AI</h2>
<p>EU Tenders AI es un servicio de inteligencia de contratación pública nativo de agentes. Indexa datos públicos de TED, PLACSP y de las fuentes nacionales bajo umbral activadas que tengan registros en vivo, y los expone vía REST y MCP. Los datos personales que tratamos se limitan a lo necesario para operar el servicio:</p>
<ul>
  <li><strong>Solicitudes de demo</strong> — cuando solicitas una demo, almacenamos el email que nos facilitas, además del canal, la URL de origen, las marcas de tiempo del ciclo de vida y, si existen, los campos de campaña de primer contacto (parámetros UTM, referrer inicial y ruta de aterrizaje).</li>
  <li><strong>Cookies de marketing</strong> — los píxeles de Meta y X solo se cargan si aceptas las cookies de marketing. Puedes rechazarlas; el sitio sigue funcionando.</li>
  <li><strong>Emails de compra o suscripción</strong> — cuando compras un pack de créditos o te suscribes con el checkout de Creem, almacenamos el email del checkout para crear tu clave de API y tu cuenta de facturación.</li>
  <li><strong>Claves de API</strong> — generamos tu clave de cliente en el checkout y te la enviamos por email. Solo se almacena un hash criptográfico de la clave en el servidor; la clave en claro nunca se persiste tras su entrega.</li>
  <li><strong>Comprobantes de pago</strong> — las compras de créditos y los pagos por llamada con saldo se registran como filas de comprobante con importe, endpoint, proveedor y estado. Los pagos con tarjeta los gestiona Creem de principio a fin (Merchant of Record); nunca vemos ni almacenamos números de tarjeta.</li>
</ul>
<h2>Cuánto tiempo conservamos los datos</h2>
<p>Los emails de demo se conservan mientras la solicitud es nueva; cuando un lead pasa a contactado, usado, pagado o perdido, se purga a los 180 días. El email y los filtros del radar de un plan de pago se conservan mientras el plan esté activo y al menos hasta 30 días después de su fin; luego se aplica la purga de 180 días. Los leads nuevos nunca se eliminan automáticamente. Los registros de suscripción y pago se conservan mientras la cuenta esté activa y durante el periodo exigido por las normas aplicables de pago y conciliación.</p>
<h2>Quién puede acceder a los datos</h2>
<p>El acceso se limita a los operadores mediante una clave de operador del lado del servidor. No vendemos, alquilamos ni compartimos datos personales con terceros con fines de marketing. Dependemos de encargados de tratamiento acotados: Creem (pagos) y Resend (email transaccional).</p>
<h2>Tus derechos</h2>
<p>Solicita la eliminación o plantea una pregunta sobre privacidad por email en <a href="mailto:{email}">{email}</a>.</p>`,
    },
    terms: {
      title: 'Términos del servicio',
      metaTitle: 'Términos del servicio',
      metaDescription: 'Condiciones de uso del índice de contratación pública, de los precios y de las claves de API.',
      body: `
<h2>Servicio</h2>
<p>EU Tenders AI ofrece inteligencia de contratación pública con evidencia: licitaciones TED de toda la UE por encima del umbral, más las fuentes nacionales bajo umbral que el índice en vivo realmente contiene, compradores, proveedores y señales deterministas de renovación, consultables vía REST y MCP. Todos los valores proceden de fuentes públicas o de heurísticas deterministas sobre ellas; EU Tenders AI nunca inventa datos.</p>
<h2>Uso</h2>
<p>Puedes usar el servicio para la evaluación profesional de oportunidades de contratación pública y para integrarlo en tus propias herramientas y agentes, con sujeción a estos términos y a los términos aplicables de las fuentes de origen (TED, PLACSP y los portales nacionales citados en <a href="/es/data">datos</a>). No debes usar el servicio para infringir la ley, abusar o saturar la API, revender el índice en bruto como producto competidor ni eludir el pago.</p>
<h2>Trial</h2>
<p>Cuando está activado, <code>POST /v1/trial</code> inicia un trial de 14 días sin tarjeta. El trial incluye una clave API <code>lct_</code>, 25 consultas REST y MCP en vivo y el email semanal del radar de renovaciones medium/high durante esos 14 días. Se emite un trial por email. Puedes darte de baja del email semanal con el enlace de cada mensaje. El trial no incluye una suscripción de pago Radar, Pro o Team.</p>
<h2>Precios y pago</h2>
<p>Los endpoints tienen precio por llamada; los precios completos se publican en <a href="/v1/pricing">/v1/pricing</a>. Pagas con packs de créditos prepagos comprados con tarjeta a través de Creem (<code>POST /v1/creem/checkout</code>) y consumes el saldo enviando <code>x-client-key</code>; las suscripciones también se pagan con Creem. Creem procesa los pagos como Merchant of Record; nunca vemos los datos de la tarjeta.</p>
<p>Los precios de los planes de pago con tarjeta no incluyen IVA. El IVA aplicable, o la inversión del sujeto pasivo B2B de la UE con un NIF-IVA válido, se gestiona en el checkout de Creem.</p>
<h2>Claves de API y créditos</h2>
<p>Tu clave de API se emite una sola vez y se te envía por email tras el checkout; solo se almacena un hash. Guárdala bien: es el único identificador de tu saldo de créditos, y un saldo perdido no se puede recuperar actualmente. Los créditos prepagados no caducan nunca.</p>
<h2>Calidad de los datos</h2>
<p>Los valores indexados proceden de fuentes públicas con evidencia. Las señales de renovación y de oportunidad son heurísticas deterministas; la confianza refleja la fuerza de la evidencia, no una probabilidad. EU Tenders AI no declara una certificación, un SLA de disponibilidad ni idoneidad para una decisión concreta. Verifica antes de basar una decisión material en los datos.</p>
<h2>Propiedad intelectual</h2>
<p>La aplicación EU Tenders AI está disponible bajo licencia MIT. Los datos indexados siguen sujetos a los términos de sus fuentes de origen.</p>
<h2>Cambios y contacto</h2>
<p>Podemos actualizar estos términos; el uso continuado tras publicar un cambio constituye aceptación. ¿Preguntas? Email a <a href="mailto:{email}">{email}</a>.</p>
<p><em>Última actualización: septiembre de 2026.</em></p>`,
    },
    status: {
      title: 'Estado',
      metaTitle: 'Estado del índice de licitaciones',
      metaDescription:
        'El estado del servicio y la frescura de TED, PLACSP y las fuentes nacionales activadas son valores operativos. Esta página no declara un SLA.',
      body: '<p>El estado del servicio y la actualización de las fuentes son valores operativos, no garantías. Los recuentos, los rangos indexados y la última ingesta correcta salen del índice. Consulta los metadatos de la respuesta y contacta con nosotros para informar de una incidencia. Aquí no se declara ningún SLA de disponibilidad. Esta página no inventa cobertura.</p>',
    },
  },
  notFound: { title: 'No encontrado', heading: 'No encontrado' },
  footer: {
    desc: 'EU Tenders AI indica a las pymes europeas de software, IT y ciberseguridad qué contratos públicos se van a volver a licitar, con la evidencia de cada señal.',
    product: 'Producto',
    company: 'Empresa',
    contact: 'Contacto',
    useCases: 'Casos de uso',
    pricing: 'Precios',
    docs: 'Documentación',
    mcp: 'MCP',
    coverageAndMethodology: 'Cobertura y metodología',
    methodology: 'Metodología',
    security: 'Seguridad',
    privacy: 'Privacidad',
    terms: 'Términos',
    status: 'Estado',
    github: 'GitHub (MIT)',
    tenderIntelligence: 'Inteligencia de licitaciones',
    provenance:
      'Evidencia: cada fila de datos expone <code>meta.provenance</code> como <code>[{ source, source_ref, url }]</code>.',
    copyright: '© {year} EU Tenders AI',
    backToLicita: 'Volver a EU Tenders AI',
    about: 'Acerca de',
    disclaimer:
      'EU Tenders AI es un servicio independiente y no está afiliado a la Unión Europea ni a sus instituciones.',
  },
  jsonLd: {
    description:
      'EU Tenders AI muestra a pymes europeas de software, IT y ciber qué contratos públicos se relicitan. Radar de renovaciones de software e IT (CPV 48 y 72). TED cubre la UE por encima del umbral. La cobertura bajo umbral sigue el índice en vivo.',
  },
  plans: {
    vat: 'Precios sin IVA. El IVA aplicable, o la inversión del sujeto pasivo B2B de la UE con un NIF-IVA válido, se gestiona en el checkout de Creem.',
    vatLanding: 'Precios sin IVA.',
    vatSuffix: '+ IVA',
    billingMonthly: 'Mensual',
    billingAnnual: 'Anual',
    saveBadge: '2 meses gratis',
    periodAnnual: 'al año',
    free: {
      name: 'Gratis',
      price: '0 €',
      period: 'email semanal',
      desc: 'Resumen semanal de 5 renovaciones de tu CPV y tu zona. Sin tarjeta.',
      cta: 'Recibir mi radar semanal',
    },
    radar: {
      name: 'Radar',
      price: '39 €',
      period: 'al mes',
      desc: 'El listado de renovaciones de tu mercado, cada semana. 390 € + IVA al año si se factura anualmente.',
      cta: 'Quiero Radar',
    },
    pro: {
      name: 'Pro',
      price: '99 €',
      period: 'al mes',
      desc: 'Radar más el contexto del órgano de contratación y del adjudicatario, para una lista corta de trabajo. 990 € + IVA al año si se factura anualmente.',
      cta: 'Quiero Pro',
    },
    team: {
      name: 'Team',
      price: '199 €',
      period: 'al mes',
      desc: 'Cinco usuarios en Pro, más acceso de lectura a la API para vuestras herramientas.',
      cta: 'Quiero Team',
    },
    interestCta: 'Avisarme cuando se abra',
    payCta: 'Continuar al pago',
    intervalLabel: 'Periodicidad',
    monthlyRadar: 'Mensual, 39 € + IVA',
    annualRadar: 'Anual, 390 € + IVA',
    monthlyPro: 'Mensual, 99 € + IVA',
    annualPro: 'Anual, 990 € + IVA',
    chosenFree: 'Has elegido el plan Gratis. El alta no pide tarjeta.',
    chosenRadar: 'Has elegido Radar (39 € + IVA al mes o 390 € + IVA al año). El pago todavía no está activo en este entorno. Deja tu email y te avisaremos cuando se abra el checkout de Radar. Ahora no se pide tarjeta.',
    chosenPro: 'Has elegido Pro (99 € + IVA al mes o 990 € + IVA al año). El pago todavía no está activo en este entorno. Deja tu email y te avisaremos cuando se abra el checkout de Pro. Ahora no se pide tarjeta.',
    chosenTeam: 'Has elegido Team (199 € + IVA al mes, 5 usuarios y API de lectura). El pago todavía no está activo en este entorno. Deja tu email y te avisaremos cuando se abra el checkout de Team. Ahora no se pide tarjeta.',
    interestSuccess: 'Listo. Guardamos tu interés en {plan}. Te escribiremos a {email} cuando se abra el pago. No se ha pedido tarjeta.',
    payRadarMonthly: 'Has elegido Radar, 39 € + IVA al mes. El pago continúa en Creem. No vemos los datos de la tarjeta.',
    payRadarAnnual: 'Has elegido Radar, 390 € + IVA al año. El pago continúa en Creem. No vemos los datos de la tarjeta.',
    payProMonthly: 'Has elegido Pro, 99 € + IVA al mes. El pago continúa en Creem. No vemos los datos de la tarjeta.',
    payProAnnual: 'Has elegido Pro, 990 € + IVA al año. El pago continúa en Creem. No vemos los datos de la tarjeta.',
    payTeamMonthly: 'Has elegido Team, 199 € + IVA al mes. El pago continúa en Creem. No vemos los datos de la tarjeta.',
    checkoutNoscript: 'Sin JavaScript guardamos el email como interés y no se abre el pago.',
  },
  consent: {
    title: 'Cookies de marketing',
    body: 'Usamos cookies de marketing opcionales para medir anuncios de Meta y X. Permanecen desactivadas salvo que aceptes. Si rechazas, las cookies necesarias del sitio siguen funcionando.',
    accept: 'Aceptar',
    reject: 'Rechazar',
    settings: 'Configurar cookies',
  },
  roi: {
    title: 'Una renovación CPV 72 real junto al precio de Radar',
    lead: 'Una renovación real de servicios IT de la muestra pública, junto a Radar a 39 €/mes sin IVA. Las cifras salen del índice; si falta un valor, se indica que no consta.',
    empty: 'No hay una renovación CPV 72 próxima con importe de contrato publicado en la muestra actual.',
    value: 'Importe del contrato',
    country: 'País',
    window: 'Fin del contrato',
    price: 'Precio Radar',
    priceValue: '39 €/mes',
  },
  acquisition: {
    title: 'Cómo usan el radar los equipos de contratación',
    expireTitle: 'Detectar contratos IT y de seguridad que vencen',
    expireBody: 'Detecta clientes del sector público cuyos contratos de IT o seguridad vencen en 6-12 meses, mientras la ventana de preparación sigue abierta.',
    competitorsTitle: 'Seguir contratos de competidores antes de la republicación',
    competitorsBody: 'Sigue los contratos que vencen de tus competidores antes de que se vuelvan a publicar, para preparar la siguiente convocatoria.',
    bidsTitle: 'Preparar ofertas con meses de antelación',
    bidsBody: 'Usa la ventana estimada de renovación para preparar ofertas con meses de antelación a la publicación.',
  },
  calendar: {
    offer: 'Opcional: reserva una llamada de 15 minutos para ajustar los filtros de CPV y país.',
    cta: 'Reservar una llamada de 15 minutos',
  },
  radarPage: {
    title: 'Contratos públicos de software que vencen',
    metaDescription:
      'Filtra contratos de software y ciberseguridad que vencen en 6 a 12 meses: adjudicatario, importe y fuente de cada señal.',
    h1: 'Qué contratos vuelven y quién los tiene',
    intro:
      'Filtra la muestra pública por CPV, órgano de contratación, zona y fin de contrato. Una fila por procedimiento, primero el que vence antes; los de menos de 15.000 € o de menos de 6 meses no entran cuando la fuente lo indica. La confianza baja va marcada como estimación: es la fuerza de la evidencia, no una probabilidad.',
    filtersLabel: 'Filtrar la muestra',
    cpvLabel: 'CPV',
    windowLabel: 'Fin del contrato',
    window6: 'Antes de 6 meses',
    window12: 'En 6 a 12 meses',
    buyerLabel: 'Órgano de contratación',
    buyerPlaceholder: 'Nombre del organismo',
    regionLabel: 'Zona',
    regionPlaceholder: 'ES511',
    apply: 'Actualizar',
    renewalsTitle: 'Renovaciones',
    opportunitiesTitle: 'Licitaciones ya publicadas',
    opportunitiesIntro:
      'Anuncios recientes del mismo corte de CPV. Es lo que ya está en el mercado, al lado de los contratos que todavía no se han vuelto a licitar.',
    oppHeaders: {
      title: 'Licitación',
      buyer: 'Órgano de contratación',
      cpv: 'CPV',
      value: 'Importe estimado',
      published: 'Publicación',
      deadline: 'Plazo',
      region: 'Zona',
      source: 'Fuente',
    },
    noscript: 'Esta tabla se carga del índice en vivo. Sin JavaScript, abre GET /v1/radar/preview.',
  },
  developersPage: {
    title: 'API y MCP de contratación pública',
    metaDescription:
      'Llamadas REST y herramientas MCP al índice de EU Tenders AI, pagadas desde tu saldo de créditos prepagos comprado con tarjeta en Creem. Los planes para personas están en la página de precios.',
    h1: 'API y MCP para integraciones',
    intro:
      'Si quieres que una persona lea el radar, empieza en Precios. Los planes de pago de esa página no incluyen IVA. El IVA aplicable, o la inversión del sujeto pasivo B2B de la UE con un NIF-IVA válido, se gestiona en el checkout de Creem. Esta página es la interfaz para máquinas: llamadas REST de pago y herramientas MCP. No hace falta nada de aquí para recibir el email semanal.',
    docsCta: 'Leer la documentación',
    mcpCta: 'Servidor MCP',
    ladderTitle: 'Pago por llamada',
  },
  glossary: {
    title: 'Glosario de contratación para renovaciones IT',
    metaTitle: 'Glosario: CPV, NUTS, renovaciones',
    metaDescription:
      'Definiciones claras de CPV 48/72, regiones NUTS, acuerdos marco y tipos de señal de renovación de EU Tenders AI — con honestidad, sin inventar cobertura.',
    intro:
      'Definiciones breves que profesionales y agentes reutilizan al leer filas de EU Tenders AI. Priman los términos de TED, PLACSP y de las fuentes nacionales cuando difieren; EU Tenders AI nunca inventa valores ausentes.',
    body: `
<h2>CPV 48 — paquetes de software y sistemas de información</h2>
<p>La división <strong>48</strong> del Vocabulario Común de Contratos Públicos cubre paquetes de software y sistemas de información. El foco pyme IT de EU Tenders AI suele filtrar adjudicaciones y renovaciones con prefijos CPV de esta familia cuando el anuncio de origen los informa. Si el CPV falta en origen, EU Tenders AI lo deja en null / <strong>No consta</strong>.</p>
<h2>CPV 72 — servicios de TI</h2>
<p>La división <strong>72</strong> cubre servicios de TI: consultoría, desarrollo, soporte y afines. Muchos contratos públicos de software y ciber están aquí o en divisiones IT vecinas. Los filtros de prefijo en el <a href="/es/radar">Radar</a> y la API usan el CPV publicado; no reclasifican anuncios.</p>
<h2>Códigos de región NUTS</h2>
<p>Los códigos <strong>NUTS</strong> (Nomenclatura de Unidades Territoriales Estadísticas) ubican el <strong>lugar de ejecución</strong> de las adjudicaciones (por ejemplo ES511), no el país del comprador. EU Tenders AI guarda la región cuando la fuente la aporta. Los campos vacíos siguen vacíos: no se infieren del nombre del órgano.</p>
<h2>Acuerdo marco</h2>
<p>Un <strong>acuerdo marco</strong> fija condiciones (a menudo un tope de valor y una duración) bajo las que se pueden adjudicar pedidos. EU Tenders AI puede mostrar señales de renovación por caducidad de marco cuando adjudicaciones y fechas históricas implican una ventana abierta. Los importes de marco en origen son techos, no gasto demostrado.</p>
<h2>Tipos de señal de renovación</h2>
<p>EU Tenders AI emite tres tipos de heurística determinista sobre adjudicaciones históricas:</p>
<ul>
<li><code>duration_expiry</code> — la duración del contrato sugiere una ventana de nueva licitación aún abierta.</li>
<li><code>framework_expiry</code> — el calendario del acuerdo marco implica una ventana próxima o abierta.</li>
<li><code>recurrence</code> — la cadencia de adjudicaciones del órgano implica un ciclo probable, sin afirmar una probabilidad de ganar.</li>
</ul>
<p>La confianza es fuerza de la evidencia (<code>low</code> | <code>medium</code> | <code>high</code>), nunca una probabilidad calibrada. Método completo: <a href="/es/methodology">metodología</a>.</p>
<h2>Siguiente lectura</h2>
<p>Aplica estos términos en la guía pilar <a href="/es/guides/prioritize-public-it-renewals">Cómo priorizar renovaciones IT públicas</a>, revisa muestras con forma real en el <a href="/es/radar">Radar</a> o abre misiones de agente en <a href="/es/use-cases">Casos de uso</a>.</p>`,
  },
  guidePrioritize: {
    title: 'Cómo priorizar renovaciones IT públicas',
    metaTitle: 'Priorizar renovaciones IT públicas',
    metaDescription:
      'Guía pilar para pymes de software y ciber: detectar ventanas de renovación, inspeccionar adjudicatarios con evidencia y enfocar la siguiente oferta — sin inventar coberturas.',
    intro:
      'Los portales públicos entierran el momento. Esta guía explica cómo EU Tenders AI ayuda a un profesional a decidir dónde enfocar la siguiente actividad de contratación — con señales deterministas de renovación y evidencia de origen.',
    body: `
<h2>1. Empieza por la decisión, no por cada anuncio</h2>
<p>El trabajo es elegir qué cuentas de software, IT o ciberseguridad merecen preparación antes de que se publique una nueva licitación. EU Tenders AI indexa anuncios de adjudicación TED por defecto, PLACSP cuando esa fuente está activada y fuentes nacionales bajo umbral cuando esa ingesta está activada y el índice en vivo tiene registros. No declara un porcentaje fijo de cobertura nacional ni inventa compradores, importes o fechas ausentes.</p>
<h2>2. Detecta contratos que entran en ventana de renovación</h2>
<p>Usa el <a href="/es/radar">Radar</a> o <code>GET /v1/renewals</code> para listar señales con ventana abierta. Cada señal lleva un tipo (<code>duration_expiry</code>, <code>framework_expiry</code> o <code>recurrence</code>), una etiqueta de confianza como fuerza de evidencia y un objeto basis. Las definiciones están en el <a href="/es/glossary">glosario</a> y la <a href="/es/methodology">metodología</a>.</p>
<h2>3. Inspecciona al adjudicatario y el anuncio de origen</h2>
<p>En cada candidato, lee quién tiene el contrato hoy, el importe publicado, la ventana y <code>meta.provenance</code> (<code>source</code>, <code>source_ref</code>, <code>url</code>). Prefiere citar la URL del anuncio de origen. Si un campo faltaba en origen, mantén <strong>No consta</strong>: no rellenes huecos para un argumentario comercial.</p>
<h2>4. Ordena el foco del equipo o del agente</h2>
<p>Prioriza filas con ventana abierta, mayor confianza porque hay más tipos de evidencia, y CPV/zona alineados con tu oferta. Conecta los mismos sobres a agentes vía <a href="/es/use-cases">casos de uso</a> y la superficie de <a href="/es/developers">desarrolladores</a>. Comprobación gratuita de formas: <a href="/v1/demo">GET /v1/demo</a>.</p>
<h2>5. Lo que esta guía se niega a afirmar</h2>
<p>EU Tenders AI no predice probabilidad de ganar, no inventa tamaños de índice ni sustituye la revisión legal del anuncio oficial. Las señales de renovación son heurísticas deterministas sobre adjudicaciones públicas históricas. Cita las fuentes de origen al republicar.</p>
<p class="muted"><a href="/es/glossary">Glosario</a> · <a href="/es/radar">Radar</a> · <a href="/es/use-cases/renewals-forecasting">Caso de uso de renovaciones</a> · <a href="/es/data">Resumen de datos</a></p>`,
  },
};
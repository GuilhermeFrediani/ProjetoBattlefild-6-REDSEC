/* Tabs */
const tabButtons = document.querySelectorAll('.tab-btn')
const tabContents = document.querySelectorAll('.tab-content')

tabButtons.forEach(btn => {
    btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-tab')

        tabButtons.forEach(b => b.classList.remove('active'))
        tabContents.forEach(c => c.classList.remove('active'))

        btn.classList.add('active')
        document.getElementById(target).classList.add('active')
    })
})

/* Input */
const apiKeyInput = document.getElementById('apiKey')
const classSelect = document.getElementById('classSelect')
const questionInput = document.getElementById('questionInput')
const askButton = document.getElementById('askButton')
const chatMessages = document.getElementById('chatMessages')

const markdownToHTML = (text) => {
    const converter = new showdown.Converter()
    return converter.makeHtml(text)
}

/* === CHAT HISTORY === */
let chatHistory = []
let isWaitingResponse = false

/* === CONSTRUTOR DE CONTEXTO === */
const buildContext = (weaponClass) => {
    let contexto = ''

    if (weaponClass === 'Todas' || weaponClass === '') {
        contexto = `## CATÁLOGO COMPLETO BF6 REDSEC\n\n${resumoTodas()}\n\n## MÉTRICAS BASE\n`
        Object.entries(metricasBase).forEach(([nome, m]) => {
            contexto += `${nome}: DANO=${m.dano} CAD=${m.cadencia}rpm VEL=${m.velocidade}m/s CONT=${m.controle} MOB=${m.mobilidade} ADS=${m.ads}ms ALC3D=${m.alcance3d}m\n`
        })
    } else {
        contexto = `## CLASSE: ${weaponClass.toUpperCase()}\n\n${resumoClasse(weaponClass)}\n\n## MÉTRICAS DESTA CLASSE\n`
        const armas = catalogoArmas[weaponClass]
        if (armas) {
            Object.keys(armas).forEach(nome => {
                const m = metricasBase[nome]
                if (m) {
                    contexto += `${nome}: DANO=${m.dano} CAD=${m.cadencia}rpm VEL=${m.velocidade}m/s HIPFIRE=${m.hipfire} PREC=${m.precisao} CONT=${m.controle} MOB=${m.mobilidade} RECARGA=${m.recarga}s ADS=${m.ads}ms ALC3D=${m.alcance3d}m\n`
                }
                const canos = armas[nome].canos || []
                const carregadores = armas[nome].carregadores || []
                if (canos.length > 0) contexto += `  Canos Específicos: ${canos.join(', ')}\n`
                if (carregadores.length > 0) contexto += `  Carregadores Específicos: ${carregadores.join(', ')}\n`
            })
        }
    }
    
    // Adiciona Acessórios Gerais para o Council
    contexto += `\n## ACESSÓRIOS GERAIS DISPONÍVEIS (Use para complementar builds)\n`
    Object.entries(acessoriosGerais).forEach(([cat, itens]) => {
        contexto += `${cat}: ${itens.join(', ')}\n`
    })

    // Adiciona dados do Excel se disponíveis
    if (Object.keys(excelWeaponData).length > 0) {
        contexto += `\n## DADOS TTK DO EXCEL (valores em ms por distância)\n`
        Object.entries(excelWeaponData).forEach(([nome, sheets]) => {
            const ttkClass = sheets['TTK class']
            if (ttkClass) {
                const entries = Object.entries(ttkClass).slice(0, 4)
                contexto += `${nome}: ${entries.map(([d, v]) => `${d}m=${v}ms`).join(', ')}\n`
            }
        })
    }

    return contexto
}

/* === REDSEC TECHNICAL COUNCIL (Multi-Agent System) === */
const BOTS = [
    { id: "The First Principles Thinker", role: "Reconstrói a solução de build partindo das verdades e estatísticas fundamentais do zero, ignorando preconceitos comunitários." },
    { id: "The Expansionist", role: "Busca oportunidades de acessórios, modificadores ocultos e sinergias que possam ter sido completamente ignorados na proposta base." },
    { id: "The Outsider", role: "Analisa o problema bruto de recuo e mobilidade com olhos totalmente limpos, livres de viés, preferências ou metas pré-existentes." },
    { id: "The Executor", role: "Foca nos passos puramente práticos e imediatos de implementação (ex: como controlar o recuo na mão, padrões de spray e tuning)." }
];

const callGeminiCouncilBot = async (bot, question, weaponClass, contexto, apiKey) => {
    const geminiURL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent'
    
    const prompt = `Você é o bot "${bot.id}" do Conselho Técnico REDSEC.
Sua diretriz absoluta: ${bot.role}

CONHECIMENTO HARDCODED:
- Inimigo sem placa: 100 HP | 1 Placa: 140 HP | 2 Placas: 180 HP
- Avalie o TTK e dano com base nestes HPs.
- LIMITE DE PONTOS: A build completa NÃO PODE passar de 100 pontos (pts).

REGRAS DE ACESSÓRIOS POR ARMA:
- M277: BLOQUEADA de Ponta Sintética (30pts) e Invólucro Polímero/Leve (10pts)
- NVO-228E: BLOQUEADA de Ponta Sintética (30pts)
- USG-90: BLOQUEADA de Ponta Sintética (30pts)
- MP5A3: BLOQUEADA de Invólucro Polímero/Leve (10pts)
- QBZ-192: BLOQUEADA de Esconde-Flash
- Cano Crio (20pts): Disponível apenas para M277, MP5A3, NVO-228E, QBZ-192, USG-90
- Cano Estendido genérico: 5pts (NÃO 15pts)

DADOS DA ARMA/CLASSE:
${contexto}

PEDIDO DO USUÁRIO:
${question}

Sua análise DEVE incluir:
1. Build proposta com todos os slots (Mira, Cano, Cano Inferior, Bocal, Ergonomia, Superior, Munição)
2. Custo de cada acessório entre parênteses
3. Soma total em pontos (deve ser ≤ 100)
4. Análise TTK contra 100/140/180 HP

Seja extremamente técnico e direto. Máximo de 500 caracteres.`

    const contents = [{ role: "user", parts: [{ text: prompt }] }]

    const response = await fetch(geminiURL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({ contents })
    })
    const data = await response.json()
    if (data.error) throw new Error(data.error.message || 'Erro API Gemini')
    return { botId: bot.id, review: data.candidates[0].content.parts[0].text }
}

const callGeminiChairman = async (reviews, question, weaponClass, contexto, apiKey) => {
    const geminiURL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent'
    
    // Embaralha as reviews para avaliação sem viés de ordem
    const shuffledReviews = reviews.sort(() => Math.random() - 0.5)
    const reviewsText = shuffledReviews.map((r, i) => `=== ANÁLISE ${i+1} (${r.botId}) ===\n${r.review}`).join('\n\n')

    const prompt = `Você é o CHAIRMAN do Conselho Técnico REDSEC.
Você recebeu 4 análises de bots especializados (Peer Review Cego) sobre a pergunta do usuário.

BOTS DO CONSELHO:
1. The First Principles Thinker - Reconstrói a solução do zero
2. The Expansionist - Busca oportunidades ignoradas
3. The Outsider - Analisa sem viés
4. The Executor - Foca em implementação prática

SUA MISSÃO:
1. Avaliar TODAS as 4 análises criticamente
2. Se alguma propor absurdos matemáticos contra o TTK (100/140/180 HP), DESCARTE-A
3. Sintetizar a MELHOR build possível combinando o melhor de cada análise
4. Corrigir erros comuns: custo de pontos errado, acessórios bloqueados, valores inventados

REGRAS DE FORMATAÇÃO (OBRIGATÓRIO):
- Build DEVE conter todos os slots: Mira, Cano, Cano Inferior, Bocal, Ergonomia, Superior, Munição
- REGRAS DE MUNIÇÃO POR ARMA:
  * M277: BLOQUEADA de Ponta Sintética (30pts) e Invólucro Polímero/Leve (10pts)
  * NVO-228E: BLOQUEADA de Ponta Sintética (30pts)
  * USG-90: BLOQUEADA de Ponta Sintética (30pts)
  * MP5A3: BLOQUEADA de Invólucro Polímero/Leve (10pts)
  * QBZ-192: SEM RESTRIÇÕES de munição
- LIMITE ESTRITO: 100 PONTOS MÁXIMO
- DEVE SOMAR E EXIBIR o custo total em pontos
- Formato: lista com cada acessório + custo entre parênteses

DADOS DO CATÁLOGO:
${contexto}

PEDIDO DO USUÁRIO:
${question}

ANÁLISES DO CONSELHO:
${reviewsText}

Responda em markdown. Direto. Técnico. Caveman Mode.
Estrutura obrigatória:
**BUILD RECOMENDADA: [NOME DA ARMA]**
- Mira: [item] (Xpts)
- Cano: [item] (Xpts)
- Cano Inferior: [item] (Xpts)
- Bocal: [item] (Xpts)
- Ergonomia: [item] (Xpts)
- Superior: [item] (Xpts)
- Munição: [item] (Xpts)
**TOTAL: X/100 pts**

**ANÁLISE TTK:**
[Explicação breve do TTK contra 100/140/180 HP]

**NOTA DO CHAIRMAN:**
[Síntese do que foi descartado e por quê]`

    const contents = [{ role: "user", parts: [{ text: prompt }] }]

    const response = await fetch(geminiURL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({ contents })
    })
    const data = await response.json()
    if (data.error) throw new Error(data.error.message || 'Erro API Gemini')
    return data.candidates[0].content.parts[0].text
}

/* === RENDERIZAR MENSAGENS === */
const renderMessage = (role, content) => {
    const isAI = role === 'ai'
    const msgDiv = document.createElement('div')
    msgDiv.className = `chat-msg ${isAI ? 'ai-msg' : 'user-msg'}`

    const avatarClass = isAI ? 'ai-avatar' : 'user-avatar'
    const icon = isAI ? 'memory' : 'person'
    const sender = isAI ? 'RED-9' : 'VOCÊ'
    const time = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

    msgDiv.innerHTML = `
        <div class="chat-avatar ${avatarClass}">
            <span class="material-symbols-outlined">${icon}</span>
        </div>
        <div class="chat-bubble ${isAI ? 'ai-bubble' : 'user-bubble'}">
            <div class="chat-msg-header">
                <span class="chat-sender">${sender}</span>
                <span class="chat-time">TS: ${time}</span>
            </div>
            <div class="chat-text">${isAI ? markdownToHTML(content) : content}</div>
        </div>
    `

    chatMessages.appendChild(msgDiv)
    chatMessages.scrollTop = chatMessages.scrollHeight
}

const renderTypingIndicator = () => {
    const msgDiv = document.createElement('div')
    msgDiv.className = 'chat-msg ai-msg'
    msgDiv.id = 'typingIndicator'

    msgDiv.innerHTML = `
        <div class="chat-avatar ai-avatar">
            <span class="material-symbols-outlined">memory</span>
        </div>
        <div class="chat-bubble ai-bubble">
            <div class="chat-msg-header">
                <span class="chat-sender">RED-9</span>
                <span class="chat-time">PROCESSANDO</span>
            </div>
            <div class="typing-indicator">
                <div class="typing-dot"></div>
                <div class="typing-dot"></div>
                <div class="typing-dot"></div>
            </div>
        </div>
    `

    chatMessages.appendChild(msgDiv)
    chatMessages.scrollTop = chatMessages.scrollHeight
}

const removeTypingIndicator = () => {
    const indicator = document.getElementById('typingIndicator')
    if (indicator) indicator.remove()
}

/* === ENVIAR MENSAGEM VIA CONSELHO === */
const sendMessage = async () => {
    const apiKey = apiKeyInput.value.trim()
    const weaponClass = classSelect.value
    const question = questionInput.value.trim()

    if (!apiKey) {
        alert('Informe a API KEY do Gemini')
        return
    }
    if (!question) {
        alert('Digite sua pergunta')
        return
    }
    if (isWaitingResponse) return

    isWaitingResponse = true
    askButton.disabled = true
    questionInput.value = ''

    renderMessage('user', question)
    chatHistory.push({ role: 'user', content: question })

    renderTypingIndicator()

    try {
        if (!ttkWorkbook) await autoLoadExcelData()

        const contexto = buildContext(weaponClass)
        
        const botPromises = BOTS.map(bot => callGeminiCouncilBot(bot, question, weaponClass, contexto, apiKey))
        const reviews = await Promise.all(botPromises)
        
        const finalResponse = await callGeminiChairman(reviews, question, weaponClass, contexto, apiKey)
        
        removeTypingIndicator()

        const detectedWeapon = detectWeaponInText(finalResponse)
        if (detectedWeapon) {
            renderRichMessage(detectedWeapon, finalResponse)
        } else {
            renderMessage('ai', finalResponse)
        }
        chatHistory.push({ role: 'ai', content: finalResponse })
    } catch (error) {
        removeTypingIndicator()
        renderMessage('ai', `ERRO DO CONSELHO: ${error.message}`)
    } finally {
        isWaitingResponse = false
        askButton.disabled = false
        questionInput.focus()
    }
}

/* === DETECTAR ARMA NA RESPOSTA === */
function detectWeaponInText(text) {
    const lower = text.toLowerCase()
    const weapons = Object.keys(WEAPON_CLASS_MAP)
    for (const w of weapons) {
        if (lower.includes(w.toLowerCase())) return w
    }
    return null
}

/* === RENDERIZAR MENSAGEM RICA COM IMAGEM === */
const renderRichMessage = (weaponName, content) => {
    const classe = getWeaponClass(weaponName)
    const img = classe ? (imagensArmas[classe] && imagensArmas[classe][weaponName]) : null
    const metricas = metricasBase[weaponName]
    const excelData = excelWeaponData[weaponName]

    const msgDiv = document.createElement('div')
    msgDiv.className = 'chat-msg ai-msg'

    const time = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

    let weaponCardHTML = ''
    if (img || metricas) {
        let statsHTML = ''
        if (metricas) {
            const ttk100 = Math.ceil(100 / metricas.dano)
            const ttk140 = Math.ceil(140 / metricas.dano)
            const ttk180 = Math.ceil(180 / metricas.dano)
            const msPerShot = 60000 / metricas.cadencia
            const dps = (metricas.dano * metricas.cadencia / 60).toFixed(0)

            statsHTML = `
                <div class="rich-weapon-stats">
                    <div class="rich-stat"><span class="rich-stat-label">DANO</span><span class="rich-stat-val">${metricas.dano}</span></div>
                    <div class="rich-stat"><span class="rich-stat-label">RPM</span><span class="rich-stat-val">${metricas.cadencia}</span></div>
                    <div class="rich-stat"><span class="rich-stat-label">DPS</span><span class="rich-stat-val">${dps}</span></div>
                    <div class="rich-stat"><span class="rich-stat-label">ADS</span><span class="rich-stat-val">${metricas.ads}ms</span></div>
                    <div class="rich-stat"><span class="rich-stat-label">VEL</span><span class="rich-stat-val">${metricas.velocidade}m/s</span></div>
                    <div class="rich-stat"><span class="rich-stat-label">ALC</span><span class="rich-stat-val">${metricas.alcance3d}m</span></div>
                    <div class="rich-stat"><span class="rich-stat-label">TTK 100HP</span><span class="rich-stat-val">${Math.round((ttk100-1)*msPerShot)}ms</span></div>
                    <div class="rich-stat"><span class="rich-stat-label">TTK 140HP</span><span class="rich-stat-val">${Math.round((ttk140-1)*msPerShot)}ms</span></div>
                    <div class="rich-stat"><span class="rich-stat-label">TTK 180HP</span><span class="rich-stat-val">${Math.round((ttk180-1)*msPerShot)}ms</span></div>
                </div>
            `
        }

        let excelHTML = ''
        if (excelData) {
            const ttkClass = excelData['TTK class']
            if (ttkClass) {
                const entries = Object.entries(ttkClass).slice(0, 4)
                excelHTML = `<div class="rich-excel-data"><span class="rich-excel-label">TTK EXCEL:</span> ${entries.map(([d, v]) => `${d}m: ${v}ms`).join(' | ')}</div>`
            }
        }

        weaponCardHTML = `
            <div class="rich-weapon-card">
                ${img ? `<img class="rich-weapon-img" src="${img}" alt="${weaponName}" onerror="this.style.display='none'">` : ''}
                <div class="rich-weapon-info">
                    <div class="rich-weapon-name">${weaponName}</div>
                    <div class="rich-weapon-class">${classe || ''}</div>
                    ${statsHTML}
                    ${excelHTML}
                </div>
            </div>
        `
    }

    msgDiv.innerHTML = `
        <div class="chat-avatar ai-avatar">
            <span class="material-symbols-outlined">memory</span>
        </div>
        <div class="chat-bubble ai-bubble">
            <div class="chat-msg-header">
                <span class="chat-sender">RED-9 COUNCIL</span>
                <span class="chat-time">TS: ${time}</span>
            </div>
            ${weaponCardHTML}
            <div class="chat-text">${markdownToHTML(content)}</div>
        </div>
    `

    chatMessages.appendChild(msgDiv)
    chatMessages.scrollTop = chatMessages.scrollHeight
}

/* === EVENT LISTENERS === */
askButton.addEventListener('click', sendMessage)
questionInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        sendMessage()
    }
})

/* === ACESSÓRIOS GERAIS === */
const acessoriosGerais = {
    "Mira Telescópia": [
        "CQ RDS 1.25X (10pts)", "RO-S 1.25X (10pts)", "Mini Flex 1.00X (10pts)", "R-MR 1.00X (10pts)", "OSA-7 1.00X (10pts)",
        "RO-X 1.50X (15pts)", "US-231 1.50X (15pts)", "1P87 1.50X (15pts)", "RO-M 1.75X (15pts)", "3VZR 1.75X (15pts)", "A-P2 1.75X (15pts)",
        "BF-2M 2.50X (20pts)", "BAKER 3.00X (25pts)", "PVQ-31 4.00X (30pts)", "LDS 4.50X (30pts)", "ST Prism 5.00X (35pts)"
    ],
    "Acessórios Direito": [
        "LANTERNA (5pts)",
        "LUZ TÁTICA DISPARO SEM VISADA (10pts)",
        "LUZ TÁTICA MIRADA (10pts)"
    ],
    "Acessórios Superiores": [
        "120 MW LASER AZUL (15pts)",
        "5 MW LASER VERDE (10pts)",
        "50 MW LASER AZUL (10pts)",
        "50 MW LASER VERDE (5pts)",
        "50 MW LAZER VIOLETA (10pts)",
        "LASER VERMELHO (5pts)"
    ],
    "Bocal": [
        "COMPENSADOR DE FLASH (20pts)",
        "COMPENSADOR LINEAR (10pts)",
        "FREIO COMPENSADO (15pts)",
        "FREIO DE BOCA ÚNICO (10pts)",
        "FREIO DE BOCAL DUPLO (15pts)",
        "SUPRESSOR LONGO (20pts)",
        "SUPRESSOR LEVE (25pts)",
        "SUPRESSOR PADRÃO (20pts)",
        "SUPRESSOR PARA CURTA DISTÂNCIA (15pts)"
    ],
    "Cano Inferior": [
        "EMPUNHADURA 6H64 VERTICAL (10pts)",
        "EMPUNHADURA ANGULAR AJUSTÁVEL (15pts)",
        "EMPUNHADURA ANGULAR COMPACTA (COMPLETO) (15pts)",
        "EMPUNHADURA ANGULAR FINO (10pts)",
        "EMPUNHADURA CLÁSSICA VERTICAL (10pts)",
        "EMPUNHADURA COM NERVURA (10pts)",
        "EMPUNHADURA DOBRÁVEL (15pts)",
        "EMPUNHADURA ESTRIADA CURTA (10pts)",
        "EMPUNHADURA INCLINADA CURTA (10pts)",
        "EMPUNHADURA LIGA VERTICAL (10pts)",
        "EMPUNHADURA PEQUENA DOBRÁVEL (10pts)",
        "EMPUNHADURA PERFIL DISCRETO (10pts)",
        "EMPUNHADURA SLIM (10pts)",
        "EMPUNHADURA TEXTURIZADA CURTA (10pts)"
    ],
    "Ergonomia": [
        "AMORTECEDOR DE REPOSIÇÃO (15pts)",
        "CAPTURA DE CARREGADOR MELHORADO (15pts)",
        "COBERTURA DE TRILHO (10pts)",
        "GATILHO DE COMPETIÇÃO (15pts)",
        "SINALIZADOR DO CARREGADOR (10pts)"
    ],
    "Munição": [
        "MUNIÇÃO DE PONTA OCA (20pts)",
        "MUNIÇÃO FMJ PADRÃO (5pts)",
        "MUNIÇÃO FRAGMENTÁVEL (20pts)",
        "MUNIÇÃO INVÓLUCRO DE POLÍMERO (10pts)",
        "MUNIÇÃO NÚCLEO DE TUNGSTÊNIO (5pts)",
        "MUNIÇÃO PONTA SINTÉTICA (30pts)"
    ]
};

/* === CATÁLOGO DE ARMAS BF6 (Patch 1.3.1.5) === */
const catalogoArmas = {
    'Fuzil de Assalto': {
        'NVO-228E': {
            canos: ['Cano Curto 409mm (15pts): Hipfire +7, Vel -20%', 'Cano Estendido 458mm (5pts): Vel +24% (830 m/s)', 'Cano Leve 409mm (20pts): Mobilidade +4', 'Cano Crio (20pts): Redução de calor, Cadência +5%'],
            carregadores: ['Rápido 30 (10pts): Recarga -288ms, Mob -2', '36 Projéteis (15pts): +6 proj, Mob -4, Strafe -10%', '40 Projéteis (25pts): +10 proj, Mob -4, Strafe -10%', 'Rápido 40 (30pts): +10 proj, Recarga -288ms, Mob -6, Sprint +66ms']
        },
        'TR-7': {
            canos: ['Cano Curto 17 (15pts): Hipfire +7, Vel -21%', 'Cano Estendido 20 (15pts): Vel +25% (810 m/s)', 'Cano Leve 17 (20pts): Mobilidade +4'],
            carregadores: ['25 Projéteis (2pts): +5 proj, Mob -4, Strafe -10%', '30 Projéteis (10pts): +10 proj, Mob -4, Strafe -10%', 'Rápido 25 (25pts): +5 proj, Recarga -276ms, Mob -6, Sprint +66ms']
        },
        'VSR-2': {
            canos: ['Cano Básico 18 (10pts): Vel +25% (704 m/s)', 'Cano Estendido 20 (15pts): Vel +56% (880 m/s)', 'Cano Leve 18 (20pts): Mobilidade +4, Hipfire -7'],
            carregadores: ['Rápido 30 (10pts): Recarga -280ms, Mob -2', '36 Projéteis (15pts): +6 proj, Mob -3, Strafe -10%', '40 Projéteis (25pts): +10 proj, Mob -3, Strafe -10%', 'Rápido 40 (30pts): +10 proj, Recarga -280ms, Mob -6, Sprint +66ms']
        },
        'M433': {
            canos: ['Cano Canelado 16,5" Leve (20pts): Mob +4, ADS Strafe +10.7%, ADS -15ms', 'Cano Padrão 14,5" Curto (15pts): Hipfire +7, Vel -20%', 'Cano Protótipo 18,9" Estendido (15pts): Vel +25%, Recuo Vert -15%, ADS +25ms'],
            carregadores: ['Rápido 30 (10pts): Recarga -280ms', '36 Projéteis (15pts): +6 proj, Mob -2', '40 Projéteis (25pts): +10 proj, Mob -3, Strafe -10%', 'Rápido 40 (30pts): +10 proj, Recarga -280ms, Mob -6, Sprint +66ms']
        }
    },
    'Carabinas': {
        'GRT-BC': {
            canos: ['Cano Estendido 14.5 ALT (5pts): Vel +25% (750 m/s), Alcance 3D +20% (72m), ADS +15ms', 'Cano Leve 10 (20pts): Mobilidade +4 (64), ADS -25ms (175ms), Vel -15% (510 m/s)'],
            carregadores: ['30 Rápido (10pts): Recarga -420ms (1.980s), Sprint +10ms', '36 Projéteis (15pts): +6 proj, Mob -2, Sprint +20ms', '45 Projéteis (35pts): +15 proj, Mob -6, Strafe -15.4%, Sprint +50ms', '45 Rápido (40pts): +15 proj, Recarga -300ms (2.100s), Mob -7, Sprint +65ms']
        },
        'M277': {
            canos: ['Cano Fuzil 16 Estendido (5pts): Vel +25% (725 m/s), Alcance 3D +20% (72m), ADS +15ms', 'Cano 16 Ext. Pesado (10pts): Vel +30% (754 m/s), Recuo Vert -15% (0.61°), ADS +25ms', 'Cano 13 Pesado (10pts): Recuo Vert -12.5% (0.63°), ADS +5ms', 'Cano 13 Leve (20pts): Mobilidade +3 (65), ADS Strafe +10.7%, ADS -15ms (175ms)', 'Cano Crio (20pts): Redução de calor, Cadência +5%'],
            carregadores: ['25 Projéteis (20pts): +5 proj, Mob -2, Recarga +150ms', 'Rápido 25 (25pts): +5 proj, Recarga -270ms (1.880s), Mob -3', '30 Projéteis (40pts): +10 proj, Mob -6, Recarga +300ms, Sprint +25ms']
        },
        'M4A1': {
            canos: ['Cano Curto 409mm (15pts): Vel +25% (762 m/s), Recuo Vert -15% (0.58°), ADS +20ms', 'Cano Leve 12.5 (20pts): Mobilidade +3 (63), ADS -20ms (180ms)', 'Cano Curto 11.5 (15pts): ADS -15ms (185ms), Mob +2, Vel -15% (520 m/s)'],
            carregadores: ['Rápido 30 (10pts): Recarga -450ms (1.900s), Sprint +10ms', '36 Projéteis (15pts): +6 proj, Mob -2', '40 Projéteis (25pts): +10 proj, Mob -5, Recarga +300ms', 'Rápido 40 (30pts): +10 proj, Recarga -300ms (2.050s), Mob -6, Sprint +40ms']
        },
        'QBZ-192': {
            canos: ['Cano 14.5 Comum Estendido (5pts): Vel +25% (805 m/s)', 'Cano Crio (20pts): Redução de calor, Cadência +5%'],
            carregadores: ['Rápido 30 (10pts): Recarga -467ms (~2.100s)', '36 Projéteis (15pts): +6 proj, Mob -2', '40 Projéteis (25pts): +10 proj, Mob -6'],
            bocais: ['Compensador Linear (10pts): Precisão 31->34, Controle 38->35, Variação 23.5°->18.0°', 'Esconde-Flash (10pts): Furtividade', 'Supressor Padrão (20pts): Furtividade, Hipfire 47->40']
        },
        'SG 553R': {
            canos: ['Cano Canelado 240mm Leve (20pts): Mobilidade +4 (64)', 'Cano Longo 303mm Estendido (15pts): Vel +25% (648 m/s)'],
            carregadores: ['Rápido 30 (10pts): Recarga -450ms (~2.050s)', '36 Projéteis (15pts): +6 proj, Mob -2', '40 Projéteis (25pts): +10 proj, Mob -6', 'Rápido 40 (30pts): +10 proj, Recarga -300ms (~2.200s), Mob -7']
        }
    },
    'SMT': {
        'CZEA1': {
            canos: ['Cano Estendido 16.2" (15pts): Vel +25% (450 m/s)', 'Cano Pesado 7.7" (20pts): Mobilidade +4'],
            carregadores: ['35 Projéteis (15pts): +5 proj', 'Rápido 35 (20pts): +5 proj, Recarga -255ms (1.962s)']
        },
        'KV9': {
            canos: ['Cano Estendido 6.5" (15pts): Vel +25% (435 m/s)', 'Cano Leve 5.5" (20pts): Mobilidade +4 (72)'],
            carregadores: ['23 Projéteis (25pts): +6 proj, Mob -4, Strafe -10.6%, Sprint +33ms', '27 Projéteis (45pts): +10 proj, Mob -4, Strafe -10.6%, Sprint +33ms']
        },
        'MP5A3': {
            canos: ['Cano Estendido 245mm (5pts): Vel +25% (540 m/s)', 'Cano Crio (20pts): Redução de calor, Cadência +5%'],
            carregadores: ['40 Projéteis (25pts): +10 proj, Mob -4, Strafe -10.6%, Sprint +33ms']
        },
        'SGX': {
            canos: ['Cano Estendido 8 (10pts): Vel +25% (475 m/s)', 'Cano Curto 4.5 (15pts): Mob +3 (71), ADS -17ms (150ms), Vel -15% (323 m/s)', 'Cano Leve 6 (20pts): Controle +4 (60), Variação -13.8% (39.2°), Mob +1'],
            carregadores: ['Padrão Rápido 30 (10pts): Recarga -320ms (1.980s), Sprint +15ms', '36 Projéteis (15pts): +6 proj, Mob -3, Sprint +25ms', '41 Projéteis (25pts): +11 proj, Mob -6, Strafe -13.3%, Sprint +50ms']
        },
        'USG-90': {
            canos: ['Cano EXT. Pesado 407mm (10pts): Vel +30% (520 m/s), Recuo Vert -15% (0.51°), ADS +16ms, Mob -2', 'Cano Pesado 264mm (10pts): Variação -15% (34.0°), Controle +3 (61)', 'Cano Leve 264mm (20pts): Mobilidade +4 (72), ADS Strafe +10.6% (x0.83), ADS -12ms (155ms)', 'Cano Crio (20pts): Redução de calor, Cadência +5%'],
            carregadores: ['Sem carregadores específicos (50 projéteis base)']
        },
        'PP-19': {
            canos: ['Cano Estendido 8.3" (15pts): Vel +25% (475 m/s), ADS +15ms', 'Cano Curto 5.9" (15pts): Mob +3 (71), ADS -17ms (150ms), Vel -15% (323 m/s)'],
            carregadores: ['53 Projéteis (15pts): +5 proj, Mob -2', 'Rápido 53 (25pts): +5 proj, Recarga -300ms (2.300s), Mob -4']
        }
    },
    'DMR': {
        'SVDM': {
            canos: ['Cano Estendido 620mm Clássico (15pts): Vel +25% (1000 m/s), Alcance 3D +20% (90m), ADS +20ms', 'Cano Curto 550mm Fábrica (15pts): Recuo Vert -15% (1.02°), Vel -5% (760 m/s)', 'Cano Leve 565mm (20pts): Mobilidade +3 (61), ADS Strafe +13.3% (x0.68), ADS -20ms (210ms)'],
            carregadores: ['Rápido 10 (10pts): -20 proj, Recarga -800ms (1.800s), Mob +6 (64), ADS -30ms (200ms)', '20 High Calibre (45pts): -10 proj, Dano +4 (52 = 2 BTK CQC), Mob -4, Recarga +400ms']
        }
    },
    'ML': {
        'DRS-AIR': {
            canos: ['Cano Pesado 16.5 (10pts): Recuo Vert -15% (0.68°), Variação -10% (46.8°), ADS +25ms', 'Cano EXT. Pesado 20 (10pts): Vel +30% (884 m/s), Recuo Vert -20% (0.64°), ADS +35ms, Mob -3', 'Cano Estendido 20 (15pts): Vel +25% (850 m/s), Alcance 3D +15% (75m), ADS +20ms', 'Cano Curto 14.5 (15pts): Mobilidade +4 (54), ADS -35ms (245ms), Vel -15% (578 m/s)', 'Cano Leve 16.5 (20pts): ADS Strafe +16% (x0.58), ADS -20ms (260ms)'],
            carregadores: ['Rápido 30 (10pts): Recarga -520ms (2.050s), Sprint +10ms', '36 Projéteis (15pts): +6 proj, Mob -2', '40 Rápido (30pts): +10 proj, Recarga -320ms (2.250s), Mob -4, Sprint +30ms', '45 Projéteis (35pts): +15 proj, Mob -6, ADS Strafe -16% (x0.42), Sprint +50ms']
        },
        'KTS-100': {
            canos: ['Cano EXT. Pesado 508mm MK8 (10pts): Vel +30% (936 m/s), Recuo Vert -14.3% (0.60°), ADS +25ms', 'Cano Curto 330mm MK3 (15pts): Mobilidade +4 (52), ADS -30ms (250ms), Vel -15% (612 m/s)'],
            carregadores: ['45 Projéteis (5pts): -15 proj, Mob +4 (52), Recarga -550ms (2.900s), ADS Strafe +12% (x0.56)', '45 Rápido (10pts): -15 proj, Recarga -1000ms (2.450s), Mob +3, Sprint +10ms', '50 Projéteis (5pts): -10 proj, Mob +2, Recarga -350ms (3.100s)', '60 Aprimorado (10pts): Mesma capacidade, Recarga -200ms (3.250s)']
        },
        'M250': {
            canos: ['Cano EXT. Pesado 556mm (10pts): Vel +30% (910 m/s), Recuo Vert -15% (0.72°), ADS +25ms'],
            carregadores: ['36 Projéteis (15pts): -14 proj, Mob +4 (54), ADS -35ms (245ms), Recarga -550ms (2.400s)']
        },
        'RPK-74M': {
            canos: ['Cano Pesado 521mm (10pts): Recuo Vert -15% (0.55°), Variação -10% (31.5°), ADS +25ms', 'Cano EXT. Pesado 590mm (10pts): Vel +30% (949 m/s), Recuo Vert -20% (0.52°), ADS +35ms', 'Cano Curto 419mm (15pts): Mobilidade +4 (56), ADS -35ms (245ms), Vel -15% (620 m/s)'],
            carregadores: ['36 Projéteis (5pts): -9 proj, Mob +3 (55), Recarga -400ms (2.450s)', '45 Rápido (10pts): Mesma capacidade, Recarga -500ms (2.350s), Sprint +10ms', '50 Projéteis (10pts): +5 proj, Mob -2', '60 Projéteis (20pts): +15 proj, Mob -5, Recarga +500ms (3.350s)']
        }
    },
    'Fuzil de Precisão': {
        'M2010 ESR': {
            canos: ['Cano Leve 24 (20pts): ADS -40ms (380ms), Mobilidade +3 (43)', 'Cano Estendido 16 (15pts): Vel +25% (1062 m/s), ADS +30ms (450ms), Mob -3'],
            carregadores: ['Rápido 5 (10pts): Recarga -620ms (2.480s)', 'Rápido 8 (15pts): +3 proj, Recarga -350ms (2.750s), ADS +20ms']
        }
    }
}

/* === MéTRICAS BASE DAS ARMAS (Patch 1.3.1.5) === */
const metricasBase = {
    'NVO-228E': { dano: 33, cadencia: 654, carregador: 30, hipfire: 40, precisao: 24, controle: 41, mobilidade: 52, recarga: 2.500, velocidade: 671, ads: 250, alcance3d: 54 },
    'TR-7': { dano: 33, cadencia: 720, carregador: 20, hipfire: 40, precisao: 17, controle: 27, mobilidade: 52, recarga: 2.400, velocidade: 648, ads: 250, alcance3d: 54 },
    'VSR-2': { dano: 25, cadencia: 900, carregador: 30, hipfire: 47, precisao: 18, controle: 45, mobilidade: 52, recarga: 2.434, velocidade: 563, ads: 250, alcance3d: 54 },
    'M433': { dano: 25, cadencia: 830, carregador: 30, hipfire: 40, precisao: 20, controle: 43, mobilidade: 52, recarga: 2.384, velocidade: 670, ads: 250, alcance3d: 54 },
    'GRT-BC': { dano: 25, cadencia: 750, carregador: 30, hipfire: 40, precisao: 32, controle: 52, mobilidade: 60, recarga: 2.400, velocidade: 600, ads: 200, alcance3d: 60 },
    'M277': { dano: 25, cadencia: 800, carregador: 20, hipfire: 42, precisao: 30, controle: 50, mobilidade: 62, recarga: 2.150, velocidade: 580, ads: 190, alcance3d: 60 },
    'M4A1': { dano: 25, cadencia: 780, carregador: 30, hipfire: 40, precisao: 33, controle: 53, mobilidade: 60, recarga: 2.350, velocidade: 610, ads: 200, alcance3d: 60 },
    'QBZ-192': { dano: 25, cadencia: 771, carregador: 30, hipfire: 47, precisao: 31, controle: 38, mobilidade: 60, recarga: 2.567, velocidade: 644, ads: 200, alcance3d: 54 },
    'SG 553R': { dano: 33, cadencia: 720, carregador: 30, hipfire: 47, precisao: 23, controle: 39, mobilidade: 60, recarga: 2.500, velocidade: 519, ads: 200, alcance3d: 54 },
    'CZEA1': { dano: 25, cadencia: 981, carregador: 30, hipfire: 47, precisao: 20, controle: 50, mobilidade: 68, recarga: 2.217, velocidade: 360, ads: 167, alcance3d: 54 },
    'KV9': { dano: 25, cadencia: 1080, carregador: 17, hipfire: 47, precisao: 23, controle: 62, mobilidade: 68, recarga: 2.384, velocidade: 348, ads: 167, alcance3d: 54 },
    'MP5A3': { dano: 25, cadencia: 771, carregador: 30, hipfire: 47, precisao: 34, controle: 53, mobilidade: 68, recarga: 2.517, velocidade: 432, ads: 167, alcance3d: 54 },
    'SGX': { dano: 25, cadencia: 850, carregador: 30, hipfire: 47, precisao: 28, controle: 56, mobilidade: 68, recarga: 2.300, velocidade: 380, ads: 167, alcance3d: 54 },
    'USG-90': { dano: 20, cadencia: 900, carregador: 50, hipfire: 47, precisao: 30, controle: 58, mobilidade: 68, recarga: 2.650, velocidade: 400, ads: 167, alcance3d: 54 },
    'PP-19': { dano: 25, cadencia: 850, carregador: 53, hipfire: 47, precisao: 25, controle: 55, mobilidade: 68, recarga: 2.600, velocidade: 380, ads: 167, alcance3d: 48 },
    'SVDM': { dano: 40, cadencia: 300, carregador: 30, hipfire: 25, precisao: 75, controle: 45, mobilidade: 58, recarga: 2.600, velocidade: 800, ads: 230, alcance3d: 75 },
    'DRS-AIR': { dano: 25, cadencia: 700, carregador: 30, hipfire: 30, precisao: 45, controle: 45, mobilidade: 50, recarga: 2.570, velocidade: 680, ads: 280, alcance3d: 65 },
    'KTS-100': { dano: 25, cadencia: 650, carregador: 60, hipfire: 30, precisao: 48, controle: 60, mobilidade: 48, recarga: 3.450, velocidade: 720, ads: 280, alcance3d: 65 },
    'M250': { dano: 25, cadencia: 800, carregador: 50, hipfire: 30, precisao: 42, controle: 50, mobilidade: 50, recarga: 2.950, velocidade: 700, ads: 280, alcance3d: 65 },
    'RPK-74M': { dano: 20, cadencia: 600, carregador: 45, hipfire: 30, precisao: 46, controle: 62, mobilidade: 52, recarga: 2.850, velocidade: 730, ads: 280, alcance3d: 65 },
    'M2010 ESR': { dano: 100, cadencia: 52, carregador: 5, hipfire: 10, precisao: 99, controle: 10, mobilidade: 40, recarga: 3.100, velocidade: 850, ads: 420, alcance3d: 100 }
}

/* === MAPA DE IMAGENS DAS ARMAS (Nova pasta) === */
const imgPath = 'assets/Nova pasta'
const imagensArmas = {
    'Fuzil de Assalto': {
        'NVO-228E': `${imgPath}/Fuzil de Assalto/NVO-228E.png`,
        'TR-7': `${imgPath}/Fuzil de Assalto/TR-7.png`,
        'VSR-2': `${imgPath}/Fuzil de Assalto/VCR-2.png`,
        'M433': `${imgPath}/Fuzil de Assalto/M433.png`
    },
    'Carabinas': {
        'GRT-BC': `${imgPath}/Carabinas/GRT-BC.png`,
        'M277': `${imgPath}/Carabinas/M277.png`,
        'M4A1': `${imgPath}/Carabinas/M4A1.png`,
        'QBZ-192': `${imgPath}/Carabinas/QBZ-192.png`,
        'SG 553R': `${imgPath}/Carabinas/SG 553R.png`
    },
    'SMT': {
        'CZEA1': `${imgPath}/SMT/CZEA1.png`,
        'KV9': `${imgPath}/SMT/KV9.png`,
        'MP5A3': `${imgPath}/SMT/MP5A3.png`,
        'SGX': `${imgPath}/SMT/SGX.png`,
        'USG-90': `${imgPath}/SMT/USG-90.png`,
        'PP-19': `${imgPath}/SMT/PP-19.png`
    },
    'DMR': {
        'SVDM': `${imgPath}/DMR/SVDM.png`
    },
    'ML': {
        'DRS-AIR': `${imgPath}/ML/DRS-AIR.png`,
        'KTS-100': `${imgPath}/ML/KTS-100.png`,
        'M250': `${imgPath}/ML/M250.png`,
        'RPK-74M': `${imgPath}/ML/RPK-74M.png`
    },
    'Fuzil de Precisão': {
        'M2010 ESR': `${imgPath}/M2010 ESR/M2010 ESR.png`
    }
}


/* Helper: gera resumo de armas de uma classe */
const resumoClasse = (classe) => {
    const armas = catalogoArmas[classe]
    if (!armas) return ''
    return Object.entries(armas).map(([nome, dados]) => {
        const canos = dados.canos.join('; ')
        const carr = dados.carregadores.join('; ')
        let resumo = `**${nome}**\n- Canos: ${canos}\n- Carregadores: ${carr}`
        if (dados.bocais) {
            resumo += `\n- Bocais: ${dados.bocais.join('; ')}`
        }
        return resumo
    }).join('\n\n')
}

/* Helper: gera resumo de todas as classes */
const resumoTodas = () => {
    return Object.entries(catalogoArmas).map(([classe, armas]) => {
        const lista = Object.entries(armas).map(([nome, dados]) => {
            const canos = dados.canos ? dados.canos.join('; ') : 'Nenhum'
            const carr = dados.carregadores ? dados.carregadores.join('; ') : 'Nenhum'
            let resumo = `**${nome}**\n- Canos: ${canos}\n- Carregadores: ${carr}`
            if (dados.bocais) resumo += `\n- Bocais: ${dados.bocais.join('; ')}`
            return resumo
        }).join('\n\n')
        return `### ${classe}\n${lista}`
    }).join('\n\n')
}


/* === ARSENAL TÁTICO === */
const arsenalGrid = document.getElementById('arsenalGrid')
const filterButtons = document.querySelectorAll('.filter-btn')

const statConfig = [
    { key: 'dano', label: 'Dano', max: 100 },
    { key: 'cadencia', label: 'Cadência', max: 1000 },
    { key: 'precisao', label: 'Precisão', max: 80 },
    { key: 'controle', label: 'Controle', max: 80 },
    { key: 'mobilidade', label: 'Mobilidade', max: 80 },
    { key: 'velocidade', label: 'Vel. Proj.', max: 1100 },
    { key: 'alcance3d', label: 'Alcance 3D', max: 130 }
]

const createStatBar = (label, value, max) => {
    const pct = Math.min((value / max) * 100, 100)
    return `<div class="stat-row">
        <span class="stat-label">${label}</span>
        <div class="stat-bar"><div class="stat-bar-fill" style="width:${pct}%"></div></div>
        <span class="stat-value">${value}</span>
    </div>`
}

const createAccessoryTags = (items) => {
    return items.map(item => {
        const short = item.split('(')[0].trim()
        return `<span class="acc-tag">${short}</span>`
    }).join('')
}

const createWeaponCard = (nome, classe, dados) => {
    const img = imagensArmas[classe] && imagensArmas[classe][nome]
    const imgSrc = img || ''
    const imgEl = imgSrc ? `<img class="weapon-card-img" src="${imgSrc}" alt="${nome}" onerror="this.style.display='none'">` : `<div class="weapon-card-img" style="display:flex;align-items:center;justify-content:center;color:#3f3f46;font-size:0.7rem;font-family:Courier New,monospace;">SEM IMAGEM</div>`

    const metricas = metricasBase[nome]
    let statsHTML = ''
    if (metricas) {
        const statsToShow = [
            { key: 'dano', label: 'DMG', max: 100 },
            { key: 'cadencia', label: 'RPM', max: 1200 },
            { key: 'controle', label: 'CTRL', max: 80 },
            { key: 'mobilidade', label: 'MOB', max: 80 }
        ]
        statsHTML = '<div class="weapon-card-stats">'
        statsToShow.forEach(s => {
            const val = metricas[s.key]
            const pct = Math.min((val / s.max) * 100, 100)
            statsHTML += `<div class="weapon-card-stat-row">
                <span class="weapon-card-stat-label">${s.label}</span>
                <div class="weapon-card-stat-bar"><div class="weapon-card-stat-fill" style="width:${pct}%"></div></div>
                <span class="weapon-card-stat-val">${val}</span>
            </div>`
        })
        statsHTML += '</div>'
    }

    return `<div class="weapon-card" data-weapon="${nome}" data-class="${classe}">
        ${imgEl}
        <div class="weapon-card-body">
            <div class="weapon-card-header">
                <span class="weapon-card-name">${nome}</span>
                <span class="weapon-card-class">${classe}</span>
            </div>
            ${statsHTML}
        </div>
    </div>`
}

const renderArsenal = (filtro) => {
    let html = ''
    const classes = filtro === 'Todas' ? Object.keys(catalogoArmas) : [filtro]
    classes.forEach(classe => {
        const armas = catalogoArmas[classe]
        if (!armas) return
        Object.entries(armas).forEach(([nome, dados]) => {
            html += createWeaponCard(nome, classe, dados)
        })
    })
    arsenalGrid.innerHTML = html || '<p class="no-weapons-msg">NENHUMA ARMA ENCONTRADA.</p>'
    attachCardListeners()
}

/* === SPECS DAS ARMAS === */
const specsArmas = {
    'M433': {
        fabricante: 'REDSEC MFG.', calibre: '5.56x45mm NATO', modoDisparo: 'AUTO / SEMI',
        magazine: '30 PROJÉTEIS', serial: 'RS-99-M4-033',
        lore: 'Fuzil de assalto modular de alta cadência projetado para operações de resposta rápida. Sua construção em polímero reforçado com grafeno permite leveza sem precedentes mantendo a rigidez necessária para disparos precisos sob calor extremo. Utilizada extensivamente durante a Crise de 2042, tornou-se arma favorita de operativos de elite devido à facilidade de manutenção em ambientes hostis.',
        notaTatica: 'A M433 apresenta uma penalidade de dispersão ao disparar em modo automático prolongado. Recomenda-se o uso de rajadas curtas para engajamentos acima de 50 metros.',
        alcance: 'MÉDIO', manejo: 'SUPERIOR', peso: '3.2 KG', tipo: 'ASSALTO'
    },
    'M277': {
        fabricante: 'REDSEC MFG.', calibre: '5.56x45mm NATO', modoDisparo: 'AUTO / SEMI',
        magazine: '30 PROJÉTEIS', serial: 'RS-27-M2-077',
        lore: 'Carabina compacta modular de alta cadência projetada para operações de resposta rápida em ambientes urbanos. Sua construção em polímero reforçado com grafeno permite leveza sem precedentes mantendo a rigidez necessária para disparos precisos sob calor extremo.',
        notaTatica: 'A M277 apresenta uma penalidade de dispersão ao disparar em modo automático prolongado. Recomenda-se o uso de rajadas curtas para engajamentos acima de 50 metros.',
        alcance: 'MÉDIO', manejo: 'SUPERIOR', peso: '3.0 KG', tipo: 'CARABINA'
    },
    'NVO-228E': {
        fabricante: 'NORDIC DEFENSE', calibre: '5.56x45mm NATO', modoDisparo: 'AUTO / SEMI',
        magazine: '30 PROJÉTEIS', serial: 'RS-88-NV-228',
        lore: 'Desenvolvida pela Nordic Defense Systems, a NVO-228E é uma plataforma de assalto de última geração com sistema de recuo compensado integrado. Seu design escandinavo prioriza ergonomia e confiabilidade em condições árticas extremas.',
        notaTatica: 'Velocidade de projétil superior permite engajamentos eficazes a distâncias estendidas. O cano leve de 409mm oferece vantagem de mobilidade sem comprometer a letalidade.',
        alcance: 'MÉDIO-LONGO', manejo: 'EQUILIBRADO', peso: '3.4 KG', tipo: 'ASSALTO'
    },
    'TR-7': {
        fabricante: 'TACTICAL RESPONSE', calibre: '5.56x45mm NATO', modoDisparo: 'AUTO / SEMI',
        magazine: '20 PROJÉTEIS', serial: 'RS-77-TR-007',
        lore: 'O TR-7 foi projetado pela Tactical Response Arms como uma plataforma compacta de alta cadência. Seu carregador reduzido de 20 projéteis é compensado por um sistema de recarga ultrarrápido e precisão excepcional em rajadas controladas.',
        notaTatica: 'Carregador limitado de 20 projéteis exige disciplina de tiro. Priorize rajadas curtas e utilize o carregador rápido de 25 para missões de alta intensidade.',
        alcance: 'MÉDIO', manejo: 'ÁGIL', peso: '2.8 KG', tipo: 'ASSALTO'
    },
    'VSR-2': {
        fabricante: 'REDSEC MFG.', calibre: '5.56x45mm NATO', modoDisparo: 'AUTO / SEMI',
        magazine: '30 PROJÉTEIS', serial: 'RS-99-VS-002',
        lore: 'Plataforma de assalto de cadência extrema, a VSR-2 oferece um TTK devastador no curto alcance. Seu sistema de recarga em mira aberta permite sustentação de fogo em duelos prolongados sem perder campo de visão.',
        notaTatica: 'A variação de recuo horizontal de 64,9° torna sprays prolongados imprevisíveis. Utilize bursts de 4-5 tiros para manter eficácia. A recarga em mira aberta é uma vantagem tática significativa.',
        alcance: 'CURTO-MÉDIO', manejo: 'AVANÇADO', peso: '3.1 KG', tipo: 'ASSALTO'
    },
    'GRT-BC': {
        fabricante: 'GRT INDUSTRIES', calibre: '5.56x45mm NATO', modoDisparo: 'AUTO / SEMI / RAJADA',
        magazine: '30 PROJÉTEIS', serial: 'RS-85-GR-001',
        lore: 'Carabina compacta da GRT Industries, otimizada para combate urbano e operações em espaços confinados. Seu cano estendido ALT oferece velocidade de projétil superior para sua classe com alcance ampliado.',
        notaTatica: 'Versátil em múltiplos cenários. O cano estendido ALT maximiza alcance sem sacrificar agilidade. Ideal para operadores que alternam entre CQC e engajamentos médios.',
        alcance: 'MÉDIO', manejo: 'VERSÁTIL', peso: '2.9 KG', tipo: 'CARABINA'
    },
    'M4A1': {
        fabricante: 'REDSEC MFG.', calibre: '5.56x45mm NATO', modoDisparo: 'AUTO / SEMI',
        magazine: '30 PROJÉTEIS', serial: 'RS-99-M4-001',
        lore: 'Evolução moderna da plataforma M4 clássica, a M4A1 mantém a confiabilidade lendária com melhorias em ergonomia e controle de recuo. Padrão de infantaria em diversas forças armadas ao redor do mundo.',
        notaTatica: 'Equilíbrio excepcional entre dano, controle e mobilidade. O cano curto 409mm oferece vantagem em ADS sem comprometer a letalidade. Primeira escolha para operadores versáteis.',
        alcance: 'MÉDIO', manejo: 'SUPERIOR', peso: '3.0 KG', tipo: 'CARABINA'
    },
    'QBZ-192': {
        fabricante: 'NORINCO ADVANCED', calibre: '5.8x42mm', modoDisparo: 'AUTO / SEMI',
        magazine: '30 PROJÉTEIS', serial: 'RS-QB-192-042',
        lore: 'Carabina de origem asiática modernizada com trilhos Picatinny e sistema de gás ajustável. Seu calibre 5.8mm oferece penetração superior em armaduras leves comparado ao 5.56mm padrão.',
        notaTatica: 'Apenas um cano estendido disponível limita customização. Compensar com acessórios de ergonomia e bocal para otimizar o loadout dentro do Pick 100.',
        alcance: 'MÉDIO', manejo: 'PADRÃO', peso: '3.3 KG', tipo: 'CARABINA'
    },
    'SG 553R': {
        fabricante: 'SIG TACTICAL', calibre: '5.56x45mm NATO', modoDisparo: 'AUTO / SEMI / RAJADA',
        magazine: '30 PROJÉTEIS', serial: 'RS-SG-553-007',
        lore: 'Plataforma suíça de precisão adaptada para operações táticas. A SG 553R combina a tradição de engenharia SIG com modificações de campo para combate urbano de alta intensidade.',
        notaTatica: 'Dano base elevado de 33 por tiro permite 4 BTK em condições ideais. Velocidade de projétil baixa exige compensação de lead a distâncias superiores a 40 metros.',
        alcance: 'CURTO-MÉDIO', manejo: 'PRECISO', peso: '3.5 KG', tipo: 'CARABINA'
    },
    'CZEA1': {
        fabricante: 'CZ DEFENSE', calibre: '9x19mm Parabellum', modoDisparo: 'AUTO / SEMI',
        magazine: '30 PROJÉTEIS', serial: 'RS-CZ-001-019',
        lore: 'Submetralhadora tática de altíssima cadência projetada para operações de limpeza de salas e combate em ambientes confinados. A CZEA1 redefine o padrão de mobilidade na categoria SMT.',
        notaTatica: 'Mobilidade excepcional de 68 permite dominar mapas urbanos. Cadência de 850 RPM esvazia o pente rapidamente — discipline o gatilho em engajamentos médios.',
        alcance: 'CURTO', manejo: 'ÁGIL', peso: '2.4 KG', tipo: 'SMT'
    },
    'KV9': {
        fabricante: 'KALASHNIKOV TACTICAL', calibre: '9x19mm Parabellum', modoDisparo: 'AUTO / SEMI',
        magazine: '17 PROJÉTEIS', serial: 'RS-KV-009-019',
        lore: 'SMT compacta de origem russa com design minimalista e letalidade concentrada. O KV9 sacrifica capacidade de pente por mobilidade máxima e tempo de reação instantâneo.',
        notaTatica: 'Carregador extremamente limitado de 17 projéteis. Priorize o acessório de 27 projéteis para missões prolongadas. Excelente para rush agressivo em mapas fechados.',
        alcance: 'CURTO', manejo: 'ULTRA-ÁGIL', peso: '2.1 KG', tipo: 'SMT'
    },
    'MP5A3': {
        fabricante: 'HECKLER & KOCH', calibre: '9x19mm Parabellum', modoDisparo: 'AUTO / SEMI / RAJADA',
        magazine: '30 PROJÉTEIS', serial: 'RS-MP-5A3-019',
        lore: 'Lendária plataforma MP5 modernizada com trilhos e ergonomia aprimorada. A MP5A3 mantém o status de SMT mais confiável do mundo com controle de recuo superior para sua classe.',
        notaTatica: 'Apenas um cano estendido e um carregador disponíveis limitam customização. Foque em acessórios gerais (empunhadura, bocal) para maximizar o potencial.',
        alcance: 'CURTO-MÉDIO', manejo: 'PRECISO', peso: '2.5 KG', tipo: 'SMT'
    },
    'SGX': {
        fabricante: 'SIG TACTICAL', calibre: '9x19mm Parabellum', modoDisparo: 'AUTO / SEMI',
        magazine: '30 PROJÉTEIS', serial: 'RS-SG-X-009',
        lore: 'SMT de última geração da SIG com sistema de cano modular que permite alternar entre configurações de combate próximo e médio alcance. Design futurista com ergonomia excepcional.',
        notaTatica: 'Três opções de cano oferecem versatilidade incomparável. O cano leve 6" melhora controle de recuo, ideal para sprays controlados em rajadas médias.',
        alcance: 'CURTO-MÉDIO', manejo: 'VERSÁTIL', peso: '2.6 KG', tipo: 'SMT'
    },
    'USG-90': {
        fabricante: 'US DEFENSE CORP', calibre: '9x19mm Parabellum', modoDisparo: 'AUTO / SEMI',
        magazine: '50 PROJÉTEIS', serial: 'RS-US-090-019',
        lore: 'Submetralhadora de alta capacidade com carregador integral de 50 projéteis. A USG-90 foi projetada para operações de supressão em ambientes urbanos onde a troca de pente é um luxo.',
        notaTatica: 'Sem carregadores específicos — o pente de 50 projéteis é fixo. Compensar com canos pesados para controle de recuo e acessórios de ergonomia para mobilidade.',
        alcance: 'CURTO-MÉDIO', manejo: 'PESADO', peso: '3.8 KG', tipo: 'SMT'
    },
    'PP-19': {
        fabricante: 'IZHMASH DEFENSE', calibre: '9x19mm Parabellum', modoDisparo: 'AUTO / SEMI',
        magazine: '53 PROJÉTEIS', serial: 'RS-PP-019-019',
        lore: 'Submetralhadora de origem russa com carregador helicoidal de 53 projéteis. A PP-19 foi projetada para operações de supressão sustentada em ambientes urbanos, combinando alta capacidade de munição com mobilidade excepcional.',
        notaTatica: 'Carregador helicoidal de 53 projéteis permite engajamentos prolongados sem recarga. A cadência de 850 RPM equilibra potência com controle. Priorize o cano estendido para maximizar velocidade de projétil em médio alcance.',
        alcance: 'CURTO', manejo: 'ÁGIL', peso: '2.7 KG', tipo: 'SMT'
    },
    'SVDM': {
        fabricante: 'IZHMASH PRECISION', calibre: '7.62x54mmR', modoDisparo: 'SEMI',
        magazine: '10 PROJÉTEIS', serial: 'RS-SV-DM-054',
        lore: 'Rifle de marksman designado de origem russa, o SVDM preenche a lacuna entre fuzis de assalto e rifles de precisão. Seu calibre 7.62x54mmR oferece poder de parada devastador a médias e longas distâncias.',
        notaTatica: 'O carregador de 20 projéteis é o melhor investimento da categoria — reduz dano de 48 para 52 e permite 2 BTK em CQC. Essencial para duelos de média distância.',
        alcance: 'LONGO', manejo: 'PRECISO', peso: '4.3 KG', tipo: 'DMR'
    },
    'DRS-AIR': {
        fabricante: 'DRS SYSTEMS', calibre: '7.62x51mm NATO', modoDisparo: 'AUTO / SEMI',
        magazine: '30 PROJÉTEIS', serial: 'RS-DR-AIR-051',
        lore: 'Metralhadora leve de design aerodinâmico com cinco opções de cano intercambiáveis. A DRS-AIR oferece versatilidade incomparável para adaptação em campo entre missões de supressão e suporte.',
        notaTatica: 'Cinco canos permitem adaptar a arma para qualquer cenário. O cano EXT Pesado 20" maximiza alcance e controle, ideal para posições defensivas estáticas.',
        alcance: 'MÉDIO-LONGO', manejo: 'PESADO', peso: '5.2 KG', tipo: 'ML'
    },
    'KTS-100': {
        fabricante: 'KALASHNIKOV TACTICAL', calibre: '7.62x54mmR', modoDisparo: 'AUTO / SEMI',
        magazine: '60 PROJÉTEIS', serial: 'RS-KT-100-054',
        lore: 'Metralhadora leve de alta capacidade derivada da plataforma AK moderna. A KTS-100 oferece poder de fogo sustentado com calibre pesado e carregador generoso de 60 projéteis.',
        notaTatica: 'Mobilidade reduzida de 45 exige posicionamento estratégico. Utilize como arma de suporte para suprimir avanços inimigos enquanto a equipe flanqueia.',
        alcance: 'LONGO', manejo: 'SUPORTE', peso: '6.1 KG', tipo: 'ML'
    },
    'M250': {
        fabricante: 'SIG SAUER', calibre: '6.8x51mm', modoDisparo: 'AUTO / SEMI',
        magazine: '50 PROJÉTEIS', serial: 'RS-M2-500-068',
        lore: 'Metralhadora leve de próxima geração que utiliza o calibre 6.8mm para penetrar armaduras avançadas. A M250 representa o futuro da supressão de fogo com letalidade amplificada.',
        notaTatica: 'Apenas um cano disponível limita customização. Foque em acessórios de controle de recuo e empunhadura para maximizar precisão em rajadas prolongadas.',
        alcance: 'LONGO', manejo: 'SUPORTE', peso: '5.8 KG', tipo: 'ML'
    },
    'RPK-74M': {
        fabricante: 'IZHMASH DEFENSE', calibre: '5.45x39mm', modoDisparo: 'AUTO / SEMI',
        magazine: '45 PROJÉTEIS', serial: 'RS-RP-74M-039',
        lore: 'Versão modernizada do clássico RPK russo, combinando a confiabilidade da plataforma AK com cano pesado estendido para operações de supressão prolongada.',
        notaTatica: 'Três canos oferecem flexibilidade tática. O cano EXT Pesado 590mm maximiza velocidade de projétil e alcance para posições defensivas de longo alcance.',
        alcance: 'MÉDIO-LONGO', manejo: 'VERSÁTIL', peso: '4.8 KG', tipo: 'ML'
    },
    'M2010 ESR': {
        fabricante: 'REMINGTON DEFENSE', calibre: '.338 Lapua Magnum', modoDisparo: 'BOLT-ACTION',
        magazine: '5 PROJÉTEIS', serial: 'RS-M2-010-338',
        lore: 'Rifle de precisão de elite chamberizado em .338 Lapua Magnum. O M2010 ESR é a ferramenta definitiva para eliminação de alvos prioritários a distâncias extremas com precisão cirúrgica.',
        notaTatica: 'Dano devastador de 100 por tiro elimina alvos com um único acerto no torso sem escudo. Cadência mínima de 52 RPM exige posicionamento impecável e paciência tática.',
        alcance: 'EXTREMO', manejo: 'PRECISÃO', peso: '6.8 KG', tipo: 'PRECISÃO'
    }
}

/* === MÉTRICAS REAIS PARA TERMINAL === */
const metricLabels = [
    { key: 'dano', label: 'DANO', max: 100, unit: '' },
    { key: 'cadencia', label: 'CADÊNCIA', max: 1200, unit: ' RPM' },
    { key: 'precisao', label: 'PRECISÃO', max: 80, unit: '' },
    { key: 'controle', label: 'CONTROLE', max: 80, unit: '' },
    { key: 'mobilidade', label: 'MOBILIDADE', max: 80, unit: '' },
    { key: 'velocidade', label: 'VEL. PROJÉTIL', max: 1000, unit: ' m/s' },
    { key: 'alcance3d', label: 'ALCANCE 3D', max: 100, unit: 'm' }
]

const createMetricBar = (label, value, max, unit) => {
    const pct = Math.min((value / max) * 100, 100)
    return `<div class="metric-row">
        <span class="metric-label">${label}</span>
        <div class="metric-bar"><div class="metric-bar-fill" style="width:${pct}%"></div></div>
        <span class="metric-value">${Math.round(value)}${unit}</span>
    </div>`
}

/* === RENDER WEAPON DETAIL (TERMINAL) === */
const weaponDetail = document.getElementById('weaponDetail')
const detailContent = document.getElementById('detailContent')
const backToGrid = document.getElementById('backToGrid')

const renderWeaponDetail = (nome, classe) => {
    const dados = catalogoArmas[classe] && catalogoArmas[classe][nome]
    const metricas = metricasBase[nome]
    const specs = specsArmas[nome]
    if (!dados || !metricas) return

    const img = imagensArmas[classe] && imagensArmas[classe][nome]
    const imgSrc = img || ''
    const imgEl = imgSrc ? `<img class="detail-hero-img" src="${imgSrc}" alt="${nome}" onerror="this.style.display='none'">` : ''

    // Métricas reais
    const metricBars = metricLabels.map(m => createMetricBar(m.label, metricas[m.key], m.max, m.unit)).join('')

    // Acessórios específicos
    let accessoriesHTML = ''
    if (dados.canos && dados.canos.length > 0) {
        accessoriesHTML += `<div class="accessory-group"><div class="accessory-group-title">CANOS (${dados.canos.length})</div>`
        dados.canos.forEach(c => {
            const parts = c.split(':')
            const short = parts[0].trim()
            const pts = parts[1] ? parts[1].trim() : ''
            accessoriesHTML += `<div class="accessory-item"><span class="accessory-name">${short}</span><span class="accessory-pts">${pts}</span></div>`
        })
        accessoriesHTML += '</div>'
    }
    if (dados.carregadores && dados.carregadores.length > 0) {
        accessoriesHTML += `<div class="accessory-group"><div class="accessory-group-title">CARREGADORES (${dados.carregadores.length})</div>`
        dados.carregadores.forEach(c => {
            const parts = c.split(':')
            const short = parts[0].trim()
            const pts = parts[1] ? parts[1].trim() : ''
            accessoriesHTML += `<div class="accessory-item"><span class="accessory-name">${short}</span><span class="accessory-pts">${pts}</span></div>`
        })
        accessoriesHTML += '</div>'
    }

    // Armas relacionadas da mesma classe
    let relatedHTML = ''
    const armasDaClasse = Object.keys(catalogoArmas[classe] || {})
    const outrasArmas = armasDaClasse.filter(a => a !== nome)
    if (outrasArmas.length > 0) {
        relatedHTML = '<div class="related-weapons-section"><div class="related-title">ARMAS DA CLASSE</div><div class="related-grid">'
        outrasArmas.forEach(armaNome => {
            const armaImg = imagensArmas[classe] && imagensArmas[classe][armaNome]
            const armaSrc = armaImg || ''
            relatedHTML += `<div class="related-card" data-weapon="${armaNome}" data-class="${classe}">
                <img src="${armaSrc}" alt="${armaNome}" onerror="this.style.display='none'">
                <div class="related-card-name">${armaNome}</div>
            </div>`
        })
        relatedHTML += '</div></div>'
    }

    const tacticalAttrs = specs ? `
        <div class="tactical-attrs">
            <div class="attr-box"><div class="attr-label">ALCANCE</div><div class="attr-value">${specs.alcance}</div></div>
            <div class="attr-box"><div class="attr-label">MANEJO</div><div class="attr-value">${specs.manejo}</div></div>
            <div class="attr-box"><div class="attr-label">PESO</div><div class="attr-value">${specs.peso}</div></div>
            <div class="attr-box"><div class="attr-label">TIPO</div><div class="attr-value">${specs.tipo}</div></div>
        </div>
    ` : ''

    const notaHTML = specs && specs.notaTatica ? `
        <div class="detail-panel tactical-note-panel">
            <div class="panel-header">
                <span class="panel-icon">ℹ</span>
                <span class="panel-title">NOTA TÁTICA</span>
            </div>
            <div class="tactical-note">${specs.notaTatica}</div>
        </div>
    ` : ''

    const specsHTML = specs ? `
        <div class="detail-panel">
            <div class="panel-header">
                <span class="panel-icon">◉</span>
                <span class="panel-title">ESPECIFICAÇÕES</span>
            </div>
            <div class="spec-row"><span class="spec-label">FABRICANTE</span><span class="spec-value">${specs.fabricante}</span></div>
            <div class="spec-row"><span class="spec-label">CALIBRE</span><span class="spec-value">${specs.calibre}</span></div>
            <div class="spec-row"><span class="spec-label">MODO DISPARO</span><span class="spec-value">${specs.modoDisparo}</span></div>
            <div class="spec-row"><span class="spec-label">MAGAZINE</span><span class="spec-value">${specs.magazine}</span></div>
            <div class="spec-row"><span class="spec-label">SERIAL</span><span class="spec-value">${specs.serial}</span></div>
        </div>
    ` : ''

    detailContent.innerHTML = `
        <div class="detail-hero">
            ${imgEl}
            <div class="detail-hero-info">
                <div class="detail-hero-status">ESTADO: OPERACIONAL</div>
                <h2 class="detail-hero-name">${nome}</h2>
                <div class="detail-hero-class">${classe.toUpperCase()}</div>
                <p class="detail-hero-desc">${specs ? specs.lore.split('.')[0] + '.' : ''}</p>
                ${tacticalAttrs}
                <div class="detail-hero-actions">
                    <button class="btn-equip">EQUIPAR</button>
                    <button class="btn-simulate">SIMULAR</button>
                </div>
            </div>
        </div>
        <div class="detail-grid">
            <div class="detail-col">
                <div class="detail-panel">
                    <div class="panel-header">
                        <span class="panel-icon">◧</span>
                        <span class="panel-title">MÉTRICAS</span>
                    </div>
                    ${metricBars}
                </div>
                <div class="detail-panel">
                    <div class="panel-header">
                        <span class="panel-icon">✦</span>
                        <span class="panel-title">ACESSÓRIOS ESPECÍFICOS</span>
                    </div>
                    ${accessoriesHTML}
                </div>
            </div>
            <div class="detail-col">
                ${notaHTML}
                ${specsHTML}
                <div class="detail-panel">
                    <div class="panel-header">
                        <span class="panel-icon">▤</span>
                        <span class="panel-title">ARQUIVO DE LORE</span>
                    </div>
                    <p class="lore-text">${specs ? specs.lore : ''}</p>
                </div>
            </div>
            <div class="detail-col">
                ${relatedHTML}
            </div>
        </div>
        <div class="terminal-footer">
            <div class="footer-meta">
                TRACKING_BAT_LINK : ONLINE<br>
                ENCRYPTION_LEVEL : 1024-BIT<br>
                STATUS : AUTHENTICATED_OPERATIVE<br>
                REDSEC INTELLIGENCE TERMINAL
            </div>
            <div class="footer-classified">© 2026 REDSEC INTELLIGENCE TERMINAL | CLASSIFIED</div>
            <div class="footer-links">
                <a href="#">OFFICIAL SITE</a>
                <a href="#">SUPPORT</a>
            </div>
        </div>
    `

    arsenalGrid.parentElement.classList.add('hidden')
    document.querySelector('.arsenal-filter').classList.add('hidden')
    weaponDetail.classList.remove('hidden')

    // Listener para cards de armas relacionadas
    document.querySelectorAll('.related-card').forEach(card => {
        card.addEventListener('click', () => {
            const rNome = card.getAttribute('data-weapon')
            const rClasse = card.getAttribute('data-class')
            renderWeaponDetail(rNome, rClasse)
            window.scrollTo(0, 0)
        })
    })

    // Listener para botão EQUIPAR
    const equipBtn = detailContent.querySelector('.btn-equip')
    if (equipBtn) {
        equipBtn.addEventListener('click', () => {
            openEquipScreen(nome, classe)
        })
    }
}

const SLOT_DEFS = [
    { id: 'bocal',        label: 'BOCAL',           anchor: { x: 18, y: 48 } },
    { id: 'cano',         label: 'CANO',            anchor: { x: 28, y: 42 } },
    { id: 'municao',      label: 'MUNIÇÃO',         anchor: { x: 42, y: 72 } },
    { id: 'carregador',   label: 'CARREGADOR',      anchor: { x: 52, y: 78 } },
    { id: 'cano_inf',     label: 'CANO INFERIOR',   anchor: { x: 38, y: 62 } },
    { id: 'acess_dir',    label: 'ACESSÓRIO DIR.',  anchor: { x: 48, y: 28 } },
    { id: 'acess_esq',    label: 'ACESSÓRIO ESQ.',  anchor: { x: 32, y: 60 } },
    { id: 'ergonomia',    label: 'ERGONOMIA',       anchor: { x: 72, y: 48 } },
    { id: 'mira_ferro',   label: 'MIRA DE FERRO',   anchor: { x: 55, y: 22 } }
]

const SLOT_POSITIONS = {
    bocal:       { top: '38%', left: '2%' },
    cano:        { top: '28%', left: '12%' },
    municao:     { top: '72%', left: '42%' },
    carregador:  { top: '78%', left: '58%' },
    cano_inf:    { top: '62%', left: '24%' },
    acess_dir:   { top: '8%',  left: '42%' },
    acess_esq:   { top: '58%', left: '8%' },
    ergonomia:   { top: '30%', left: '82%' },
    mira_ferro:  { top: '6%',  left: '68%' }
}

const ACC_IMG_BASE = 'assets/assets Acessórios Gerais'

const accessoryDB = {
    bocal: {
        compensador_linear:   { name: 'Compensador Linear',    cost: 10, img: `${ACC_IMG_BASE}/Bocal/Compensador Linear.jpeg`,   stats: { precisao: { val: 3, op: '+' }, controle: { val: 3, op: '-' } } },
        esconde_flash:        { name: 'Esconde-Flash',         cost: 10, img: `${ACC_IMG_BASE}/Bocal/Esconde-Flash.jpeg`,        stats: { furtividade: { val: 1, op: '+' } } },
        supressor_padrao:     { name: 'Supressor Padrão',      cost: 20, img: `${ACC_IMG_BASE}/Bocal/Supressor Padrão.jpeg`,     stats: { furtividade: { val: 1, op: '+' }, hipfire: { val: 7, op: '-' } } },
        supressor_leve:       { name: 'Supressor Leve',        cost: 25, img: `${ACC_IMG_BASE}/Bocal/Supressor Leve.jpeg`,       stats: { furtividade: { val: 1, op: '+' }, mobilidade: { val: 2, op: '+' } } },
        supressor_curta:      { name: 'Supressor Curta Dist.', cost: 15, img: `${ACC_IMG_BASE}/Bocal/Supressor para curta Distância.jpeg`, stats: { furtividade: { val: 2, op: '+' }, precisao: { val: 2, op: '-' } } },
        supressor_longo:      { name: 'Supressor Longo',       cost: 20, img: `${ACC_IMG_BASE}/Bocal/Supresor Longo.jpeg`,       stats: { furtividade: { val: 2, op: '+' }, alcance3d: { val: 5, op: '+', pct: true } } },
        freio_duplo:          { name: 'Freio de Bocal Duplo',  cost: 15, img: `${ACC_IMG_BASE}/Bocal/Freio de Bocal Duplo.jpeg`, stats: { controle: { val: 6, op: '+' } } },
        freio_unico:          { name: 'Freio de Boca Único',   cost: 10, img: `${ACC_IMG_BASE}/Bocal/Freio de Boca Único.jpeg`,  stats: { controle: { val: 4, op: '+' } } },
        freio_compensador:    { name: 'Freio Compensador',     cost: 15, img: `${ACC_IMG_BASE}/Bocal/Freio Compensador.jpeg`,    stats: { precisao: { val: 4, op: '+' }, controle: { val: 2, op: '-' } } },
        compensador_flash:    { name: 'Compensador de Flash',  cost: 20, img: `${ACC_IMG_BASE}/Bocal/Compensador de Flash.jpeg`, stats: { furtividade: { val: 1, op: '+' }, precisao: { val: 2, op: '+' } } }
    },
    cano: {
        cano_curto:     { name: 'Cano Curto',     cost: 10, img: null, stats: { hipfire: { val: 7, op: '+' }, velocidade: { val: 20, op: '-', pct: true } } },
        cano_estendido: { name: 'Cano Estendido',  cost: 5,  img: null, stats: { velocidade: { val: 25, op: '+', pct: true }, alcance3d: { val: 20, op: '+', pct: true }, ads: { val: 15, op: '+' } } },
        cano_leve:      { name: 'Cano Leve',       cost: 20, img: null, stats: { mobilidade: { val: 4, op: '+' } } },
        cano_pesado:    { name: 'Cano Pesado',     cost: 15, img: null, stats: { controle: { val: 3, op: '+' }, velocidade: { val: 10, op: '+', pct: true } } },
        cano_crio:      { name: 'Cano Crio',       cost: 20, img: null, stats: { cadencia: { val: 5, op: '+', pct: true }, superaquecimento: { val: 100, op: '-' } } }
    },
    carregador: {
        rapido_30:  { name: 'Rápido 30',       cost: 5,  img: null, stats: { recarga: { val: 280, op: '-' } } },
        proj_36:    { name: '36 Projéteis',     cost: 15, img: null, stats: { carregador: { val: 6, op: '+' }, mobilidade: { val: 2, op: '-' } } },
        proj_40:    { name: '40 Projéteis',     cost: 25, img: null, stats: { carregador: { val: 10, op: '+' }, mobilidade: { val: 3, op: '-' } } },
        rapido_40:  { name: 'Rápido 40',        cost: 30, img: null, stats: { carregador: { val: 10, op: '+' }, recarga: { val: 280, op: '-' }, mobilidade: { val: 6, op: '-' } } }
    },
    municao: {
        fmj_padrao:       { name: 'FMJ Padrão',              cost: 5,  img: `${ACC_IMG_BASE}/Munição/Munição FMJ Padrão (5) Pontos - Vem em toda arma por padrão/Munição FMJ Padrão (5) Pontos - Vem em toda arma por padrão..jpeg`, stats: {} },
        tungstenio:       { name: 'Núcleo Tungstênio',       cost: 5,  img: `${ACC_IMG_BASE}/Munição/Munição Núcleo de Tungstênio - Penetração (5) Pontos/Munição Núcleo de Tungstênio - Penetração (5) Pontos.jpeg`, stats: { dano: { val: 2, op: '+' } } },
        polimero_leve:    { name: 'Invólucro Polímero',      cost: 10, img: `${ACC_IMG_BASE}/Munição/Munição Invólucro de Polímero - Leve (10) Pontos/Munição Invólucro de Polímero - Leve (10) Pontos.jpeg`, stats: { mobilidade: { val: 2, op: '+' } } },
        fragmentavel:     { name: 'Fragmentável',             cost: 20, img: `${ACC_IMG_BASE}/Munição/Munição Fragmentável (20) Pontos/Munição Fragmentável (20) Pontos.jpeg`, stats: { dano: { val: 4, op: '+' }, alcance3d: { val: 10, op: '+', pct: true } } },
        ponta_oca:        { name: 'Ponta Oca',                cost: 20, img: `${ACC_IMG_BASE}/Munição/Munição de Ponta Oca (20) Pontos/Munição de Ponta Oca (20) Pontos.jpeg`, stats: { penetracao: { val: 5, op: '+' } } },
        ponta_sintetica:  { name: 'Ponta Sintética',          cost: 30, img: `${ACC_IMG_BASE}/Munição/Munição Ponta Sintética (30) Pontos/Munição Ponta Sintética (30) Pontos.jpeg`, stats: { dano: { val: 6, op: '+' }, precisao: { val: 3, op: '+' } } }
    },
    mira_ferro: {
        mira_padrao:    { name: 'Mira Padrão',          cost: 5,  img: null, stats: {} },
        mira_cq_rds:    { name: 'CQ RDS 1.25X',         cost: 10, img: `${ACC_IMG_BASE}/Mira Telescópia/Mira CQ RDS 1.25X.jpeg`, stats: { ads: { val: 10, op: '-' } } },
        mira_ro_s:      { name: 'RO-S 1.25X',           cost: 10, img: `${ACC_IMG_BASE}/Mira Telescópia/Mira RO-S - 1.25X Zoom.jpeg`, stats: { ads: { val: 10, op: '-' } } },
        mira_mini_flex: { name: 'Mini Flex 1.00X',       cost: 10, img: `${ACC_IMG_BASE}/Mira Telescópia/Mini Flex - 1.00X Zoom.jpeg`, stats: { ads: { val: 5, op: '-' } } },
        mira_r_mr:      { name: 'R-MR 1.00X',            cost: 10, img: `${ACC_IMG_BASE}/Mira Telescópia/Mira R-MR - 1.00X Zoom.jpeg`, stats: { ads: { val: 5, op: '-' } } },
        mira_osa_7:     { name: 'OSA-7 1.00X',           cost: 10, img: `${ACC_IMG_BASE}/Mira Telescópia/Mira OSA-7 - 1.00X Zoom.jpeg`, stats: { ads: { val: 5, op: '-' } } },
        mira_ro_x:      { name: 'RO-X 1.50X',            cost: 15, img: `${ACC_IMG_BASE}/Mira Telescópia/Mira ROX - 1.50X Zoom.jpeg`, stats: { ads: { val: 15, op: '-' } } },
        mira_us_231:    { name: 'US-231 1.50X',          cost: 15, img: `${ACC_IMG_BASE}/Mira Telescópia/Mira US-231 - 1.50X Zoom.jpeg`, stats: { ads: { val: 15, op: '-' } } },
        mira_1p87:      { name: '1P87 1.50X',            cost: 15, img: `${ACC_IMG_BASE}/Mira Telescópia/Mira 1P87 1.50X Zoom.jpeg`, stats: { ads: { val: 15, op: '-' } } },
        mira_ro_m:      { name: 'RO-M 1.75X',            cost: 15, img: `${ACC_IMG_BASE}/Mira Telescópia/Mira RO-M - 1.75X Zoom.jpeg`, stats: { ads: { val: 15, op: '-' } } },
        mira_3vzr:      { name: '3VZR 1.75X',            cost: 15, img: `${ACC_IMG_BASE}/Mira Telescópia/Mira 3VZR - 1.75X Zoom.jpeg`, stats: { ads: { val: 15, op: '-' } } },
        mira_a_p2:      { name: 'A-P2 1.75X',            cost: 15, img: `${ACC_IMG_BASE}/Mira Telescópia/Mira A-P2 - 1.75X ZOOM.jpeg`, stats: { ads: { val: 15, op: '-' } } },
        mira_bf_2m:     { name: 'BF-2M 2.50X',           cost: 20, img: `${ACC_IMG_BASE}/Mira Telescópia/BF-2M - 2.50X Zoom.jpeg`, stats: { ads: { val: 20, op: '-' } } },
        mira_baker:     { name: 'BAKER 3.00X',           cost: 25, img: `${ACC_IMG_BASE}/Mira Telescópia/Mira BAKER - 3.00X Zoom.jpeg`, stats: { ads: { val: 25, op: '-' } } },
        mira_pvq_31:    { name: 'PVQ-31 4.00X',          cost: 30, img: `${ACC_IMG_BASE}/Mira Telescópia/Mira PVQ-31 - 4.00X Zoom.jpeg`, stats: { ads: { val: 30, op: '-' } } },
        mira_lds:       { name: 'LDS 4.50X',             cost: 30, img: `${ACC_IMG_BASE}/Mira Telescópia/Mira LDS - 4.50X Zoom.jpeg`, stats: { ads: { val: 30, op: '-' } } },
        mira_st_prism:  { name: 'ST Prism 5.00X',        cost: 35, img: `${ACC_IMG_BASE}/Mira Telescópia/Mira ST Prism - 5.00X Zoom.jpeg`, stats: { ads: { val: 35, op: '-' } } }
    },
    ergonomia: {
        amortecedor:          { name: 'Amortecedor de Reposição',  cost: 15, img: `${ACC_IMG_BASE}/Ergonomia/Amortecedor de Reposição.jpeg`, stats: { controle: { val: 4, op: '+' } } },
        cobertura_trilho:     { name: 'Cobertura de Trilho',       cost: 10, img: `${ACC_IMG_BASE}/Ergonomia/Cobertura de Trilho.jpeg`,      stats: { mobilidade: { val: 2, op: '+' } } },
        captura_carregador:   { name: 'Captura Carregador Melhorado', cost: 15, img: `${ACC_IMG_BASE}/Ergonomia/Captura de Carregador Melhorado.jpeg`, stats: { recarga: { val: 150, op: '-' } } },
        gatilho_competicao:   { name: 'Gatilho de Competição',     cost: 15, img: `${ACC_IMG_BASE}/Ergonomia/Gatilho de Competição.jpeg`,   stats: { cadencia: { val: 30, op: '+' } } },
        sinalizador_carreg:   { name: 'Sinalizador do Carregador', cost: 10, img: `${ACC_IMG_BASE}/Ergonomia/Sinalizador do Carregador.jpeg`, stats: { furtividade: { val: 1, op: '+' } } }
    },
    acess_dir: {
        laser_5mw_verde:      { name: '5 MW Laser Verde',      cost: 10, img: `${ACC_IMG_BASE}/Acessórios Superiores/5 MW Laser Verde.jpeg`,      stats: { hipfire: { val: 3, op: '+' } } },
        laser_50mw_verde:     { name: '50 MW Laser Verde',     cost: 5,  img: `${ACC_IMG_BASE}/Acessórios Superiores/50 MW Laser Verde.jpeg`,     stats: { hipfire: { val: 5, op: '+' } } },
        laser_50mw_vermelho:  { name: 'Laser Vermelho',        cost: 5,  img: `${ACC_IMG_BASE}/Acessórios Superiores/Laser Vermelho.jpeg`,        stats: { hipfire: { val: 4, op: '+' } } },
        laser_50mw_azul:      { name: '50 MW Laser Azul',      cost: 10, img: `${ACC_IMG_BASE}/Acessórios Superiores/50 MW Laser Azul.jpeg`,      stats: { hipfire: { val: 5, op: '+' }, precisao: { val: 2, op: '+' } } },
        lazer_50mw_violeta:   { name: '50 MW Lazer Violeta',   cost: 10, img: `${ACC_IMG_BASE}/Acessórios Superiores/50 MW Lazer Violeta.jpeg`,   stats: { hipfire: { val: 5, op: '+' }, furtividade: { val: 1, op: '+' } } },
        laser_120mw_azul:     { name: '120 MW Laser Azul',     cost: 15, img: `${ACC_IMG_BASE}/Acessórios Superiores/120 MW Laser Azul.jpeg`,     stats: { hipfire: { val: 8, op: '+' } } }
    },
    acess_esq: {
        lanterna:             { name: 'Lanterna',               cost: 5,  img: `${ACC_IMG_BASE}/Acessórios Direito/Lanterna.jpeg`,                  stats: { furtividade: { val: 1, op: '+' } } },
        luz_mirada:           { name: 'Luz Tática - Mirada',    cost: 10, img: `${ACC_IMG_BASE}/Acessórios Direito/Luz Tática - Mirada.jpeg`,       stats: { precisao: { val: 3, op: '+' } } },
        luz_disparo:          { name: 'Luz Tática - Disparo',   cost: 10, img: `${ACC_IMG_BASE}/Acessórios Direito/Luz Tática - Disparo sem Visada.jpeg`, stats: { hipfire: { val: 4, op: '+' } } }
    },
    cano_inf: {
        emp_angular_ajust:    { name: 'Emp. Angular Ajustável', cost: 15, img: `${ACC_IMG_BASE}/Cano Inferior/Empunhadura Angular Ajustável.jpeg`,  stats: { controle: { val: 4, op: '+' } } },
        emp_angular_fino:     { name: 'Emp. Angular Fino',      cost: 10, img: `${ACC_IMG_BASE}/Cano Inferior/Empunhadura Angular Fino.jpeg`,       stats: { precisao: { val: 3, op: '+' } } },
        emp_angular_compl:    { name: 'Emp. Angular Completo',  cost: 15, img: `${ACC_IMG_BASE}/Cano Inferior/Empunhadura Angular Comppleto.jpeg`,  stats: { controle: { val: 6, op: '+' } } },
        emp_liga_vertical:    { name: 'Emp. Liga Vertical',     cost: 10, img: `${ACC_IMG_BASE}/Cano Inferior/Empunhadura Liga Vertical.jpeg`,     stats: { controle: { val: 3, op: '+' }, mobilidade: { val: 1, op: '+' } } },
        emp_clasica_vert:     { name: 'Emp. Clássica Vertical', cost: 10, img: `${ACC_IMG_BASE}/Cano Inferior/Empunhadura Clâssica Vertical.jpeg`, stats: { controle: { val: 3, op: '+' } } },
        emp_dobravel:         { name: 'Emp. Dobrável',          cost: 15, img: `${ACC_IMG_BASE}/Cano Inferior/Empunhadura Dobrável.jpeg`,          stats: { controle: { val: 5, op: '+' }, mobilidade: { val: 1, op: '+' } } },
        emp_texturizada:      { name: 'Emp. Texturizada Curta', cost: 10, img: `${ACC_IMG_BASE}/Cano Inferior/Empunhadura Texturizada Curta.jpeg`,  stats: { precisao: { val: 2, op: '+' } } },
        emp_silm:             { name: 'Emp. Slim',              cost: 10, img: `${ACC_IMG_BASE}/Cano Inferior/Empunhadura Silm.jpeg`,              stats: { mobilidade: { val: 3, op: '+' } } },
        emp_perfil_discreto:  { name: 'Emp. Perfil Discreto',   cost: 10, img: `${ACC_IMG_BASE}/Cano Inferior/Empunhadura Perfil Discreto.jpeg`,   stats: { furtividade: { val: 1, op: '+' } } },
        emp_pequena_dobravel: { name: 'Emp. Peq. Dobrável',     cost: 10, img: `${ACC_IMG_BASE}/Cano Inferior/Empunhadura Pequena Dobrável.jpeg`,  stats: { mobilidade: { val: 2, op: '+' } } },
        emp_inclinada:        { name: 'Emp. Inclinada Curta',   cost: 10, img: `${ACC_IMG_BASE}/Cano Inferior/Empunhadura Inclinada Curta.jpeg`,   stats: { precisao: { val: 2, op: '+' }, mobilidade: { val: 1, op: '+' } } },
        emp_estriada:         { name: 'Emp. Estriada Curto',    cost: 10, img: `${ACC_IMG_BASE}/Cano Inferior/Empunhadura Estriada Curto.jpeg`,    stats: { controle: { val: 2, op: '+' } } },
        emp_nervura:          { name: 'Emp. Com Nervura',       cost: 10, img: `${ACC_IMG_BASE}/Cano Inferior/Empunhadura Com Nervura.jpeg`,       stats: { controle: { val: 3, op: '+' } } },
        emp_6h64:             { name: 'Emp. 6H64 Vertical',     cost: 10, img: `${ACC_IMG_BASE}/Cano Inferior/Empunhadura 6H64 Vertical.jpeg`,     stats: { controle: { val: 3, op: '+' } } }
    }
}

const DEFAULT_ATTACHMENTS = {
    cano: 'cano_curto',
    carregador: 'rapido_30',
    mira_ferro: 'mira_padrao',
    municao: 'fmj_padrao'
}

const weaponRules = {
    'M433':     { maxPoints: 100, blocked: ['supressor_padrao', 'cano_crio'] },
    'TR-7':     { maxPoints: 100, blocked: ['cano_crio'] },
    'NVO-228E': { maxPoints: 100, blocked: ['ponta_sintetica'] },
    'VSR-2':    { maxPoints: 100, blocked: ['supressor_leve', 'cano_crio'] },
    'B36A4':    { maxPoints: 100, blocked: ['cano_crio'] },
    'SOR-556 MK2': { maxPoints: 100, blocked: ['cano_crio'] },
    'AK4D':     { maxPoints: 100, blocked: ['compensador_linear', 'cano_crio'] },
    'KORD 6P67': { maxPoints: 100, blocked: ['cano_crio'] },
    'L85A3':    { maxPoints: 100, blocked: ['cano_crio'] },
    'M16A4':    { maxPoints: 100, blocked: ['cano_crio'] },
    'M4A1':     { maxPoints: 100, blocked: ['cano_crio'] },
    'M277':     { maxPoints: 100, blocked: ['ponta_sintetica', 'polimero_leve'] },
    'AK-205':   { maxPoints: 100, blocked: ['cano_crio'] },
    'M417 A2':  { maxPoints: 100, blocked: ['cano_crio'] },
    'GRT-BC':   { maxPoints: 100, blocked: ['cano_crio'] },
    'QBZ-192':  { maxPoints: 100, blocked: ['esconde_flash'] },
    'SG 553R':  { maxPoints: 100, blocked: ['cano_crio'] },
    'SOR-300SC': { maxPoints: 100, blocked: ['cano_crio'] },
    'SGX':      { maxPoints: 100, blocked: ['cano_crio'] },
    'PW5A3':    { maxPoints: 100, blocked: ['cano_crio'] },
    'PW7A2':    { maxPoints: 100, blocked: ['cano_crio'] },
    'UMG-40':   { maxPoints: 100, blocked: ['cano_crio'] },
    'USG-90':   { maxPoints: 100, blocked: ['ponta_sintetica'] },
    'KV9':      { maxPoints: 100, blocked: ['cano_crio'] },
    'SCW-10':   { maxPoints: 100, blocked: ['cano_crio'] },
    'SL9':      { maxPoints: 100, blocked: ['cano_crio'] },
    'CZ3A1':    { maxPoints: 100, blocked: ['cano_crio'] },
    'PP-19':    { maxPoints: 100, blocked: ['cano_crio'] },
    'MP5A3':    { maxPoints: 100, blocked: ['polimero_leve'] },
    'SVDM':     { maxPoints: 100, blocked: ['cano_crio'] },
    'DRS-AIR':  { maxPoints: 100, blocked: ['cano_crio'] },
    'KTS-100':  { maxPoints: 100, blocked: ['cano_crio'] },
    'M250':     { maxPoints: 100, blocked: ['cano_crio'] },
    'RPK-74M':  { maxPoints: 100, blocked: ['cano_crio'] },
    'M2010 ESR': { maxPoints: 100, blocked: ['cano_crio'] }
}

let equipState = {}

function openEquipScreen(nome, classe) {
    const img = imagensArmas[classe] && imagensArmas[classe][nome]
    if (!img) return

    const rules = weaponRules[nome] || { maxPoints: 100, blocked: [] }

    equipState = { weapon: nome, classe, slots: {} }
    for (const slot of SLOT_DEFS) {
        const defKey = DEFAULT_ATTACHMENTS[slot.id]
        equipState.slots[slot.id] = defKey || null
    }

    let overlay = document.getElementById('equipOverlay')
    if (overlay) overlay.remove()

    overlay = document.createElement('div')
    overlay.id = 'equipOverlay'
    overlay.className = 'equip-overlay'

    const header = document.createElement('div')
    header.className = 'equip-header'
    const label = document.createElement('span')
    label.className = 'equip-header-label'
    label.textContent = 'ARMA SELECIONADA'
    const nameSpan = document.createElement('span')
    nameSpan.className = 'equip-header-name'
    nameSpan.textContent = nome
    const classSpan = document.createElement('span')
    classSpan.className = 'equip-header-class'
    classSpan.textContent = classe.toUpperCase()
    const closeBtn = document.createElement('button')
    closeBtn.className = 'equip-close'
    closeBtn.textContent = '\u00d7'
    header.appendChild(label)
    header.appendChild(nameSpan)
    header.appendChild(classSpan)
    header.appendChild(closeBtn)

    const pointsEl = document.createElement('div')
    pointsEl.className = 'equip-points'
    const pl = document.createElement('span')
    pl.className = 'equip-points-label'
    pl.textContent = 'PONTOS:'
    const pv = document.createElement('span')
    pv.className = 'equip-points-val'
    pv.id = 'equipPointsVal'
    pv.textContent = rules.maxPoints
    const pm = document.createElement('span')
    pm.className = 'equip-points-max'
    pm.textContent = `/${rules.maxPoints}`
    pointsEl.appendChild(pl)
    pointsEl.appendChild(pv)
    pointsEl.appendChild(pm)

    const workspace = document.createElement('div')
    workspace.className = 'equip-workspace'
    workspace.id = 'equipWorkspace'

    const weaponImgWrap = document.createElement('div')
    weaponImgWrap.className = 'equip-weapon-img-wrap'
    const weaponImgEl = document.createElement('img')
    weaponImgEl.className = 'equip-weapon-img'
    weaponImgEl.src = img
    weaponImgEl.alt = nome
    weaponImgWrap.appendChild(weaponImgEl)

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('class', 'equip-lines-svg')
    svg.id = 'equipLinesSvg'

    workspace.appendChild(weaponImgWrap)
    workspace.appendChild(svg)

    for (const slot of SLOT_DEFS) {
        const box = document.createElement('div')
        box.className = 'equip-slot'
        box.id = `slot_${slot.id}`
        box.style.top = SLOT_POSITIONS[slot.id].top
        box.style.left = SLOT_POSITIONS[slot.id].left

        const line = document.createElement('div')
        line.className = 'equip-slot-line'

        const labelEl = document.createElement('div')
        labelEl.className = 'equip-slot-label'
        labelEl.textContent = slot.label

        const slotContent = document.createElement('div')
        slotContent.className = 'equip-slot-content'

        box.appendChild(line)
        box.appendChild(labelEl)
        box.appendChild(slotContent)
        workspace.appendChild(box)

        box.addEventListener('click', (e) => {
            e.stopPropagation()
            onSlotClick(slot.id)
        })
    }

    const menuPanel = document.createElement('div')
    menuPanel.className = 'equip-menu-panel'
    menuPanel.id = 'equipMenuPanel'
    menuPanel.style.display = 'none'

    overlay.appendChild(header)
    overlay.appendChild(pointsEl)
    overlay.appendChild(workspace)
    overlay.appendChild(menuPanel)
    document.body.appendChild(overlay)

    closeBtn.addEventListener('click', () => {
        overlay.classList.remove('active')
        setTimeout(() => overlay.remove(), 300)
    })
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
            overlay.classList.remove('active')
            setTimeout(() => overlay.remove(), 300)
        }
    })

    renderEquipSlots()
    updateEquipPoints()

    requestAnimationFrame(() => overlay.classList.add('active'))
}

function renderEquipSlots() {
    for (const slot of SLOT_DEFS) {
        const box = document.getElementById(`slot_${slot.id}`)
        if (!box) continue
        const content = box.querySelector('.equip-slot-content')
        content.innerHTML = ''

        const equipped = equipState.slots[slot.id]
        if (equipped) {
            const family = accessoryDB[slot.id]
            const acc = family && family[equipped]
            if (acc) {
                const costEl = document.createElement('div')
                costEl.className = 'equip-slot-cost'
                costEl.textContent = acc.cost > 0 ? `${acc.cost}\u2666` : 'PADRÃO'

                const imgEl = document.createElement('img')
                imgEl.className = 'equip-slot-acc-img'
                imgEl.src = acc.img
                imgEl.alt = acc.name
                imgEl.onerror = function() {
                    this.style.display = 'none'
                    const ph = document.createElement('div')
                    ph.className = 'equip-slot-acc-placeholder'
                    ph.textContent = acc.name.substring(0, 3)
                    this.parentElement.insertBefore(ph, this)
                }

                content.appendChild(costEl)
                content.appendChild(imgEl)
                box.classList.add('filled')
            }
        } else {
            const plusEl = document.createElement('div')
            plusEl.className = 'equip-slot-plus'
            plusEl.textContent = '+'
            content.appendChild(plusEl)
            box.classList.remove('filled')
        }
    }
}

function updateEquipPoints() {
    const rules = weaponRules[equipState.weapon] || { maxPoints: 100, blocked: [] }
    let used = 0
    for (const slotId of Object.keys(equipState.slots)) {
        const accId = equipState.slots[slotId]
        if (accId) {
            const family = accessoryDB[slotId]
            const acc = family && family[accId]
            if (acc) used += acc.cost
        }
    }
    const remaining = rules.maxPoints - used
    const el = document.getElementById('equipPointsVal')
    if (el) {
        el.textContent = remaining
        el.style.color = remaining < 0 ? '#ff1744' : remaining < 20 ? '#FBBC04' : '#00dbe9'
    }
}

function onSlotClick(slotId) {
    const rules = weaponRules[equipState.weapon] || { maxPoints: 100, blocked: [] }
    const family = accessoryDB[slotId]
    if (!family) return

    const panel = document.getElementById('equipMenuPanel')
    if (!panel) return

    while (panel.firstChild) panel.removeChild(panel.firstChild)
    panel.style.display = 'block'

    const header = document.createElement('div')
    header.className = 'equip-menu-header'
    const slotDef = SLOT_DEFS.find(s => s.id === slotId)
    header.textContent = slotDef ? slotDef.label : slotId
    const closeBtn = document.createElement('button')
    closeBtn.className = 'equip-menu-close'
    closeBtn.textContent = '\u00d7'
    closeBtn.addEventListener('click', () => { panel.style.display = 'none' })
    header.appendChild(closeBtn)
    panel.appendChild(header)

    const items = document.createElement('div')
    items.className = 'equip-menu-items'

    for (const [accId, acc] of Object.entries(family)) {
        const isBlocked = rules.blocked.includes(accId)
        const rules2 = weaponRules[equipState.weapon] || { maxPoints: 100, blocked: [] }
        let currentUsed = 0
        for (const sId of Object.keys(equipState.slots)) {
            const aId = equipState.slots[sId]
            if (aId && sId !== slotId) {
                const fam = accessoryDB[sId]
                const a = fam && fam[aId]
                if (a) currentUsed += a.cost
            }
        }
        const wouldExceed = (currentUsed + acc.cost) > rules2.maxPoints
        const item = document.createElement('div')
        item.className = `equip-menu-item${isBlocked ? ' blocked' : ''}${wouldExceed ? ' over-budget' : ''}${equipState.slots[slotId] === accId ? ' active' : ''}`

        if (isBlocked) {
            const blockedLabel = document.createElement('div')
            blockedLabel.className = 'equip-menu-blocked-label'
            blockedLabel.textContent = 'BLOQUEADO'
            item.appendChild(blockedLabel)
        }
        if (wouldExceed && !isBlocked) {
            const overLabel = document.createElement('div')
            overLabel.className = 'equip-menu-blocked-label'
            overLabel.textContent = 'LIMITE 100 PTS'
            overLabel.style.color = '#ff1744'
            item.appendChild(overLabel)
        }

        const imgEl = document.createElement('img')
        imgEl.className = 'equip-menu-item-img'
        imgEl.src = acc.img
        imgEl.alt = acc.name
        imgEl.onerror = function() {
            this.style.display = 'none'
            const ph = document.createElement('div')
            ph.className = 'equip-menu-item-ph'
            ph.textContent = acc.name.substring(0, 4)
            this.parentElement.insertBefore(ph, this)
        }

        const nameEl = document.createElement('div')
        nameEl.className = 'equip-menu-item-name'
        nameEl.textContent = acc.name

        const costEl = document.createElement('div')
        costEl.className = 'equip-menu-item-cost'
        costEl.textContent = acc.cost > 0 ? `${acc.cost} pts` : 'GRATIS'

        const statsEl = document.createElement('div')
        statsEl.className = 'equip-menu-item-stats'
        for (const [stat, info] of Object.entries(acc.stats)) {
            const statRow = document.createElement('div')
            statRow.className = 'equip-menu-stat-row'
            const arrow = document.createElement('span')
            arrow.className = info.op === '+' ? 'stat-up' : 'stat-down'
            arrow.textContent = info.op === '+' ? '\u2191' : '\u2193'
            const statName = document.createElement('span')
            statName.className = 'equip-menu-stat-name'
            statName.textContent = stat.toUpperCase()
            const statVal = document.createElement('span')
            statVal.className = `equip-menu-stat-val ${info.op === '+' ? 'stat-up' : 'stat-down'}`
            statVal.textContent = `${info.op}${info.val}${info.pct ? '%' : ''}`
            statRow.appendChild(arrow)
            statRow.appendChild(statName)
            statRow.appendChild(statVal)
            statsEl.appendChild(statRow)
        }

        item.appendChild(imgEl)
        item.appendChild(nameEl)
        item.appendChild(costEl)
        item.appendChild(statsEl)

        if (!isBlocked && !wouldExceed) {
            item.addEventListener('click', () => {
                equipState.slots[slotId] = accId
                renderEquipSlots()
                updateEquipPoints()
                panel.style.display = 'none'
            })
        }

        items.appendChild(item)
    }

    panel.appendChild(items)
}

const closeWeaponDetail = () => {
    weaponDetail.classList.add('hidden')
    arsenalGrid.parentElement.classList.remove('hidden')
    document.querySelector('.arsenal-filter').classList.remove('hidden')
}

const attachCardListeners = () => {
    document.querySelectorAll('.weapon-card').forEach(card => {
        card.addEventListener('click', () => {
            const nome = card.getAttribute('data-weapon')
            const classe = card.getAttribute('data-class')
            renderWeaponDetail(nome, classe)
        })
    })
}

if (backToGrid) {
    backToGrid.addEventListener('click', closeWeaponDetail)
}
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && weaponDetail && !weaponDetail.classList.contains('hidden')) {
        closeWeaponDetail()
    }
})

filterButtons.forEach(btn => {
    btn.addEventListener('click', () => {
        filterButtons.forEach(b => b.classList.remove('active'))
        btn.classList.add('active')
        renderArsenal(btn.getAttribute('data-filter'))
    })
})

renderArsenal('Todas')

/* === Comparativos === */
const leftWeaponSelect = document.getElementById('leftWeapon')
const rightWeaponSelect = document.getElementById('rightWeapon')
const leftWeaponCard = document.getElementById('leftWeaponCard')
const rightWeaponCard = document.getElementById('rightWeaponCard')
const comparisonStats = document.getElementById('comparisonStats')
const comparisonTitle = document.getElementById('comparisonTitle')
const comparisonDetails = document.getElementById('comparisonDetails')
const leftEdge = document.getElementById('leftEdge')
const rightEdge = document.getElementById('rightEdge')
const comparisonSpecsTable = document.getElementById('comparisonSpecsTable')

// Helper to get weapon class by name
const getWeaponClass = (weaponName) => {
    for (let classe in catalogoArmas) {
        if (catalogoArmas[classe].hasOwnProperty(weaponName)) {
            return classe
        }
    }
    return null
}

// Populate weapon select dropdowns
const populateWeaponSelects = () => {
    let options = ''
    for (let classe in catalogoArmas) {
        for (let weapon in catalogoArmas[classe]) {
            options += `<option value="${weapon}">${weapon} (${classe})</option>`
        }
    }
    leftWeaponSelect.innerHTML = '<option value="">Selecione uma arma</option>' + options
    rightWeaponSelect.innerHTML = '<option value="">Selecione uma arma</option>' + options
}

// Render comparison card
const renderComparisonCard = (weaponName, side) => {
    if (!weaponName) {
        return '<div style="padding:2rem;text-align:center;color:#849495;font-family:Space Mono,monospace;">Selecione uma arma</div>'
    }

    const classe = getWeaponClass(weaponName)
    const img = imagensArmas[classe] && imagensArmas[classe][weaponName]
    const imgSrc = img || ''
    const specs = specsArmas[weaponName]
    const capacity = specs ? specs.magazine : 'N/A'
    const caliber = specs ? specs.calibre : 'N/A'

    return `
        <div class="comparison-model-tag ${side}">MODEL: ${weaponName}</div>
        <img src="${imgSrc}" alt="${weaponName}" onerror="this.style.display='none'">
        <div class="comparison-info">
            <div class="comparison-name">${weaponName}</div>
            <div class="comparison-class">${classe}</div>
        </div>
        <div class="comparison-mini-stats">
            <div class="comparison-mini-stat">
                <label>CALIBRE</label>
                <span>${caliber}</span>
            </div>
            <div class="comparison-mini-stat">
                <label>CAPACIDADE</label>
                <span>${capacity}</span>
            </div>
        </div>
    `
}

// Render comparison stats
const renderComparisonStats = (weapon1, weapon2) => {
    if (!weapon1 || !weapon2) {
        comparisonStats.innerHTML = ''
        return
    }

    const metrics1 = metricasBase[weapon1]
    const metrics2 = metricasBase[weapon2]

    if (!metrics1 || !metrics2) {
        comparisonStats.innerHTML = ''
        return
    }

    let html = `<div class="comparison-stats-title">MÉTRICAS DE DESEMPENHO</div>`

    metricLabels.forEach(stat => {
        const key = stat.key
        const label = stat.label
        const max = stat.max
        const unit = stat.unit

        const v1 = metrics1[key]
        const v2 = metrics2[key]

        const pct1 = Math.min((v1 / max) * 100, 100)
        const pct2 = Math.min((v2 / max) * 100, 100)

        let rightBarColor = '#32ff00'
        let rightBarShadow = '0 0 10px rgba(50, 255, 0, 0.5)'
        let arrow = '↑'
        let arrowColor = '#32ff00'

        if (v2 < v1) {
            rightBarColor = '#ff3333'
            rightBarShadow = '0 0 10px rgba(255, 51, 51, 0.5)'
            arrow = '↓'
            arrowColor = '#ff3333'
        }

        html += `
            <div class="comparison-stat-row">
                <div class="comparison-stat-label">${label}</div>
                <div class="comparison-stat-bars">
                    <div class="comparison-stat-bar-left" style="width:0%; background-color:#00dbe9; box-shadow:0 0 10px rgba(0,219,233,0.5);" data-width="${pct1}%"></div>
                    <div class="comparison-stat-bar-right" style="width:0%; background-color:${rightBarColor}; box-shadow:${rightBarShadow};" data-width="${pct2}%"></div>
                </div>
                <div class="comparison-stat-values">
                    <span class="left-value">${Math.round(v1)}${unit}</span>
                    <span class="separator">|</span>
                    <span class="right-value">${Math.round(v2)}${unit}</span>
                    <span class="arrow" style="color:${arrowColor}">${arrow}</span>
                </div>
            </div>
        `
    })

    // TTK Calculation Section
    const ttks1 = calculateTTK(metrics1)
    const ttks2 = calculateTTK(metrics2)

    html += `<div class="comparison-stats-title" style="margin-top:1.5rem;">TIME-TO-KILL (TTK)</div>`

    const ttkLabels = [
        { label: 'TTK vs 100HP', key: 'ttk100' },
        { label: 'TTK vs 140HP', key: 'ttk140' },
        { label: 'TTK vs 180HP', key: 'ttk180' }
    ]

    ttkLabels.forEach(ttk => {
        const v1 = ttks1[ttk.key]
        const v2 = ttks2[ttk.key]
        const maxTTK = 800
        const pct1 = Math.min((v1 / maxTTK) * 100, 100)
        const pct2 = Math.min((v2 / maxTTK) * 100, 100)

        let rightBarColor = '#32ff00'
        let rightBarShadow = '0 0 10px rgba(50, 255, 0, 0.5)'
        let arrow = '↓'
        let arrowColor = '#32ff00'

        if (v2 > v1) {
            rightBarColor = '#ff3333'
            rightBarShadow = '0 0 10px rgba(255, 51, 51, 0.5)'
            arrow = '↑'
            arrowColor = '#ff3333'
        }

        html += `
            <div class="comparison-stat-row">
                <div class="comparison-stat-label">${ttk.label}</div>
                <div class="comparison-stat-bars">
                    <div class="comparison-stat-bar-left" style="width:0%; background-color:#00dbe9; box-shadow:0 0 10px rgba(0,219,233,0.5);" data-width="${pct1}%"></div>
                    <div class="comparison-stat-bar-right" style="width:0%; background-color:${rightBarColor}; box-shadow:${rightBarShadow};" data-width="${pct2}%"></div>
                </div>
                <div class="comparison-stat-values">
                    <span class="left-value">${Math.round(v1)}ms</span>
                    <span class="separator">|</span>
                    <span class="right-value">${Math.round(v2)}ms</span>
                    <span class="arrow" style="color:${arrowColor}">${arrow}</span>
                </div>
            </div>
        `
    })

    // DPS Section
    const dps1 = (metrics1.dano * metrics1.cadencia / 60).toFixed(1)
    const dps2 = (metrics2.dano * metrics2.cadencia / 60).toFixed(1)

    html += `<div class="comparison-stats-title" style="margin-top:1.5rem;">DPS (DANO POR SEGUNDO)</div>`
    html += `
        <div class="comparison-stat-row">
            <div class="comparison-stat-label">DPS</div>
            <div class="comparison-stat-bars">
                <div class="comparison-stat-bar-left" style="width:0%; background-color:#00dbe9; box-shadow:0 0 10px rgba(0,219,233,0.5);" data-width="${Math.min((dps1 / 600) * 100, 100)}%"></div>
                <div class="comparison-stat-bar-right" style="width:0%; background-color:${dps2 >= dps1 ? '#32ff00' : '#ff3333'}; box-shadow:0 0 10px rgba(${dps2 >= dps1 ? '50,255,0' : '255,51,51'},0.5);" data-width="${Math.min((dps2 / 600) * 100, 100)}%"></div>
            </div>
            <div class="comparison-stat-values">
                <span class="left-value">${dps1}</span>
                <span class="separator">|</span>
                <span class="right-value">${dps2}</span>
                <span class="arrow" style="color:${dps2 >= dps1 ? '#32ff00' : '#ff3333'}">${dps2 >= dps1 ? '↑' : '↓'}</span>
            </div>
        </div>
    `

    html += `
        <div class="comparison-stats-legend">
            <div class="comparison-stats-legend-item">
                <div style="background-color:#00dbe9;"></div>
                <span>${weapon1}</span>
            </div>
            <div class="comparison-stats-legend-item">
                <div style="background-color:#32ff00;"></div>
                <span>${weapon2}</span>
            </div>
        </div>
    `

    comparisonStats.innerHTML = html

    setTimeout(() => {
        document.querySelectorAll('.comparison-stat-bar-left, .comparison-stat-bar-right').forEach(bar => {
            bar.style.width = bar.dataset.width
        })
    }, 100)
}

// TTK Calculator
const calculateTTK = (metrics) => {
    const btk100 = Math.ceil(100 / metrics.dano)
    const btk140 = Math.ceil(140 / metrics.dano)
    const btk180 = Math.ceil(180 / metrics.dano)
    const msPerShot = 60000 / metrics.cadencia

    return {
        ttk100: (btk100 - 1) * msPerShot,
        ttk140: (btk140 - 1) * msPerShot,
        ttk180: (btk180 - 1) * msPerShot,
        btk100,
        btk140,
        btk180
    }
}

// Render Atributos Principais
const renderAtributosPrincipais = (weapon1, weapon2) => {
    const metrics1 = metricasBase[weapon1]
    const metrics2 = metricasBase[weapon2]

    if (!metrics1 || !metrics2) return ''

    const atributos = [
        { key: 'hipfire', label: 'DISPARO SEM VISADA', max: 100 },
        { key: 'precisao', label: 'PRECISÃO', max: 80 },
        { key: 'controle', label: 'CONTROLE', max: 80 },
        { key: 'mobilidade', label: 'MOBILIDADE', max: 80 }
    ]

    let html = `
        <div class="comparison-section">
            <div class="comparison-section-title">ATRIBUTOS PRINCIPAIS</div>
            <table class="comparison-table">
                <thead>
                    <tr>
                        <th>ATRIBUTO</th>
                        <th>${weapon1}</th>
                        <th>${weapon2}</th>
                    </tr>
                </thead>
                <tbody>
    `

    atributos.forEach(attr => {
        const v1 = metrics1[attr.key]
        const v2 = metrics2[attr.key]

        let arrow = '↑'
        let arrowColor = '#32ff00'
        if (v2 < v1) {
            arrow = '↓'
            arrowColor = '#ff3333'
        }

        html += `
            <tr>
                <td>${attr.label}</td>
                <td>${Math.round(v1)}</td>
                <td>${Math.round(v2)} <span style="color:${arrowColor}; margin-left:8px;">${arrow}</span></td>
            </tr>
        `
    })

    html += `
                </tbody>
            </table>
        </div>
    `

    return html
}

// Render Especificações Técnicas
const renderEspecificacoesTecnicas = (weapon1, weapon2) => {
    const metrics1 = metricasBase[weapon1]
    const metrics2 = metricasBase[weapon2]
    const specs1 = specsArmas[weapon1]
    const specs2 = specsArmas[weapon2]

    if (!metrics1 || !metrics2) return ''

    let html = `
        <div class="comparison-section">
            <div class="comparison-section-title">ESPECIFICAÇÕES TÉCNICAS</div>
            <table class="comparison-table">
                <thead>
                    <tr>
                        <th>ESPECIFICAÇÃO</th>
                        <th>${weapon1}</th>
                        <th>${weapon2}</th>
                    </tr>
                </thead>
                <tbody>
    `

    const specs = [
        { 
            label: 'MODOS DE DISPARO',
            getVal: (s, m) => s && s.modoDisparo ? s.modoDisparo : 'N/A'
        },
        {
            label: 'TEMPO DE RECARGA',
            getVal: (s, m) => m && m.recarga ? m.recarga.toFixed(2) + ' s' : 'N/A'
        },
        {
            label: 'VEL. PROJÉTIL',
            getVal: (s, m) => m && m.velocidade ? m.velocidade + ' m/s' : 'N/A'
        },
        {
            label: 'TEMPO DE ADS',
            getVal: (s, m) => m && m.ads ? m.ads + ' ms' : 'N/A'
        },
        {
            label: 'MULTIPLICADOR TIRO NA CABEÇA',
            getVal: (s, m) => '1.5x'
        }
    ]

    specs.forEach(espec => {
        const v1 = espec.getVal(specs1, metrics1)
        const v2 = espec.getVal(specs2, metrics2)

        html += `
            <tr>
                <td>${espec.label}</td>
                <td>${v1}</td>
                <td>${v2}</td>
            </tr>
        `
    })

    html += `
                </tbody>
            </table>
        </div>
    `

    return html
}

// Render Dados de Combate e Recuo
const renderDadosCombateRecuo = (weapon1, weapon2) => {
    const metrics1 = metricasBase[weapon1]
    const metrics2 = metricasBase[weapon2]

    if (!metrics1 || !metrics2) return ''

    const dados = [
        { key: 'dano', label: 'DANO DE LONGA DISTÂNCIA', max: 100 },
        { key: 'alcance3d', label: 'ALCANCE DE DISPARO 3D', max: 100 },
        { key: 'precisao', label: 'ALCANCE DE DISPARO PRECISO 2D', max: 80 },
        { key: 'carregador', label: 'ATRASO NA REGENERAÇÃO DE VIDA INIMIGO', max: 100 },
        { key: 'dano', label: 'MULTIPLICADOR DE COLATERAL', max: 100 },
        { key: 'recarga', label: 'RECARGA EM MIRA ABERTA', max: 10 },
        { key: 'mobilidade', label: 'MULTIPLICADOR DE VELOCIDADE DE MOVIMENTO EM MIRA ABERTA', max: 100 },
        { key: 'controle', label: 'RECUPERAÇÃO DE CORRIDA', max: 100 },
        { key: 'controle', label: 'QUANTIDADE DE RECUO', max: 100 },
        { key: 'precisao', label: 'VARIAÇÃO DE RECUO', max: 100 }
    ]

    let html = `
        <div class="comparison-section">
            <div class="comparison-section-title">DADOS DE COMBATE E RECUO</div>
            <table class="comparison-table">
                <thead>
                    <tr>
                        <th>DADO</th>
                        <th>${weapon1}</th>
                        <th>${weapon2}</th>
                    </tr>
                </thead>
                <tbody>
    `

    dados.forEach(dado => {
        let v1 = metrics1[dado.key]
        let v2 = metrics2[dado.key]

        // Customize some values based on label
        if (dado.label === 'MULTIPLICADOR DE COLATERAL') {
            v1 = '1.2x'
            v2 = '1.2x'
        } else if (dado.label === 'ATRASO NA REGENERAÇÃO DE VIDA INIMIGO') {
            v1 = '1.5 s'
            v2 = '1.5 s'
        } else if (dado.label === 'RECARGA EM MIRA ABERTA') {
            v1 = '2.0 s'
            v2 = '2.0 s'
        } else if (dado.label === 'MULTIPLICADOR DE VELOCIDADE DE MOVIMENTO EM MIRA ABERTA') {
            v1 = '0.9'
            v2 = '0.9'
        } else if (dado.label === 'RECUPERAÇÃO DE CORRIDA') {
            v1 = '0.5'
            v2 = '0.5'
        } else if (dado.label === 'QUANTIDADE DE RECUO') {
            v1 = (metrics1.controle * 0.2).toFixed(1)
            v2 = (metrics2.controle * 0.2).toFixed(1)
        } else if (dado.label === 'VARIAÇÃO DE RECUO') {
            v1 = (metrics1.precisao * 0.3).toFixed(1)
            v2 = (metrics2.precisao * 0.3).toFixed(1)
        } else if (dado.label === 'ALCANCE DE DISPARO PRECISO 2D') {
            v1 = (metrics1.alcance3d * 0.8).toFixed(0)
            v2 = (metrics2.alcance3d * 0.8).toFixed(0)
        }

        let arrow = '↑'
        let arrowColor = '#32ff00'
        if (dado.label.includes('RECUPERAR') || dado.label.includes('ATRASO') || dado.label.includes('RECARGA')) {
            if (v2 > v1) {
                arrow = '↓'
                arrowColor = '#ff3333'
            }
        } else if (v2 < v1) {
            arrow = '↓'
            arrowColor = '#ff3333'
        }

        html += `
            <tr>
                <td>${dado.label}</td>
                <td>${v1}</td>
                <td>${v2} <span style="color:${arrowColor}; margin-left:8px;">${arrow}</span></td>
            </tr>
        `
    })

    html += `
                </tbody>
            </table>
        </div>
    `

    return html
}

// Render tactical edge
const renderTacticalEdge = (weaponName, side) => {
    let text = 'Esta arma oferece um equilíbrio versátil para vários cenários de combate.'
    let tags = ['VERSATIL', 'MULTIUSO']

    const classe = getWeaponClass(weaponName)
    if (classe === 'Fuzil de Assalto') {
        text = 'Dominante em engajamentos de médio alcance. Alta penetração de armadura torna essencial para remoção de unidades pesadas em implantações de campo aberto.'
        tags = ['LONGO ALCANCE', 'PRECISÃO']
    } else if (classe === 'Carabinas') {
        text = 'Ideal para operações em ambientes confinados. Mobilidade superior permite movimento rápido e engajamentos de curto alcance.'
        tags = ['MOBILIDADE', 'CQC']
    } else if (classe === 'SMT') {
        text = 'Excelente para combate em quartos próximos. A supressão eletrônica garante furtividade mantendo uma cadência de fogo devastadora para limpeza de ambientes.'
        tags = ['CQC', 'FURTIVO']
    } else if (classe === 'Fuzil de Precisão') {
        text = 'Capaz de eliminar alvos a distâncias extremas com precisão letal. Perfeito para operações de suporte de longo alcance e reconhecimento.'
        tags = ['LONGO ALCANCE', 'PRECISÃO']
    } else if (classe === 'DMR') {
        text = 'Perfeito para engajamentos de médio alcance. Combina a precisão de um fuzil de precisão com a cadência de fogo de um fuzil de assalto.'
        tags = ['MÉDIO ALCANCE', 'PRECISÃO']
    } else if (classe === 'ML') {
        text = 'Dispara projéteis explosivos que podem eliminar grupos de inimigos e destruir veículos leves. Ideal para operações de suporte a equipe.'
        tags = ['ÁREA', 'EXPLOSIVO']
    }

    return `
        <div class="comparison-edge ${side}">
            <div class="comparison-edge-title">VANTAGEM TÁTICA: ${weaponName}</div>
            <div class="comparison-edge-text">${text}</div>
            <div class="comparison-edge-tags">
                ${tags.map(tag => `<span class="comparison-edge-tag">${tag}</span>`).join('')}
            </div>
        </div>
    `
}

// Render specs table
const renderSpecsTable = (weapon1, weapon2) => {
    const specs1 = specsArmas[weapon1]
    const specs2 = specsArmas[weapon2]

    const specKeys = ['Peso (Kg)', 'Velocidade de Recarga (s)', 'Distância Eficaz (m)', 'Tipo de Munição']

    let html = `
        <table class="comparison-specs-table">
            <thead>
                <tr>
                    <th>ESPECIFICAÇÃO</th>
                    <th>${weapon1}</th>
                    <th>${weapon2}</th>
                </tr>
            </thead>
            <tbody>
    `

    specKeys.forEach(key => {
        const v1 = specs1 ? specs1[key] : 'N/A'
        const v2 = specs2 ? specs2[key] : 'N/A'
        html += `
            <tr>
                <td>${key}</td>
                <td>${v1}</td>
                <td>${v2}</td>
            </tr>
        `
    })

    html += '</tbody></table>'

    return html
}

// Update comparison
const updateComparison = () => {
    const weapon1 = leftWeaponSelect.value
    const weapon2 = rightWeaponSelect.value

    // Always remove existing sections first
    const existingSections = document.querySelectorAll('.comparison-section')
    existingSections.forEach(section => section.remove())

    if (weapon1 && weapon2) {
        comparisonTitle.textContent = `COMPARAÇÃO: ${weapon1} VS ${weapon2}`
    } else {
        comparisonTitle.textContent = 'Comparativos REDSEC'
    }

    leftWeaponCard.innerHTML = renderComparisonCard(weapon1, 'left')
    rightWeaponCard.innerHTML = renderComparisonCard(weapon2, 'right')
    renderComparisonStats(weapon1, weapon2)

    if (weapon1 && weapon2) {
        comparisonDetails.style.display = 'block'
        leftEdge.innerHTML = renderTacticalEdge(weapon1, 'left')
        rightEdge.innerHTML = renderTacticalEdge(weapon2, 'right')

        // Add all new sections
        let detailsHTML = renderAtributosPrincipais(weapon1, weapon2)
        detailsHTML += renderEspecificacoesTecnicas(weapon1, weapon2)
        detailsHTML += renderDadosCombateRecuo(weapon1, weapon2)
        
        // Insert the new sections
        const detailsGrid = document.querySelector('.comparison-details-grid')
        if (detailsGrid) {
            detailsGrid.insertAdjacentHTML('afterend', detailsHTML)
        }
        
        // Keep the existing specs table for now
        comparisonSpecsTable.innerHTML = renderSpecsTable(weapon1, weapon2)
    } else {
        comparisonDetails.style.display = 'none'
    }
}

// Action button functions
const discardComparison = () => {
    leftWeaponSelect.value = ''
    rightWeaponSelect.value = ''
    updateComparison()
}

const confirmLoadout = () => {
    const weapon1 = leftWeaponSelect.value
    const weapon2 = rightWeaponSelect.value
    if (weapon1 && weapon2) {
        alert(`Loadout confirmado!\n\nArma 1: ${weapon1}\nArma 2: ${weapon2}`)
    }
}

// Initialize comparativos
if (leftWeaponSelect && rightWeaponSelect) {
    populateWeaponSelects()
    leftWeaponSelect.addEventListener('change', updateComparison)
    rightWeaponSelect.addEventListener('change', updateComparison)
}

/* === TTK Analysis Tab === */
const ttkFileInput = document.getElementById('ttkFileInput')
const ttkTableContainer = document.getElementById('ttkTableContainer')
const ttkChartContainer = document.getElementById('ttkChartContainer')
const ttkColorLegend = document.getElementById('ttkColorLegend')
const ttkUpload = document.getElementById('ttkUpload')
const ttkThead = document.getElementById('ttkThead')
const ttkTbody = document.getElementById('ttkTbody')
const ttkSheetLabel = document.getElementById('ttkSheetLabel')
const ttkSheetBtns = document.querySelectorAll('.ttk-sheet-btn')
const ttkChartCanvas = document.getElementById('ttkChart')
const ttkGraphError = document.getElementById('ttkGraphError')

let ttkWorkbook = null
let currentTTKSheet = 'TTK class'
let ttkChartInstance = null

/* === AUTO-LOAD EXCEL DATA FOR AI COUNCIL === */
let excelWeaponData = {}

async function autoLoadExcelData() {
    try {
        const resp = await fetch('BATTLEFIELD 6.xlsx')
        if (!resp.ok) return
        const buf = await resp.arrayBuffer()
        const wb = XLSX.read(new Uint8Array(buf), { type: 'array' })
        ttkWorkbook = wb
        if (ttkUpload) ttkUpload.style.display = 'none'
        extractWeaponDataFromExcel(wb)
    } catch (e) {
        // Excel não encontrado - sistema funciona sem ele
    }
}

function extractWeaponDataFromExcel(wb) {
    const sheetsToProcess = ['TTK class', 'TTK all', 'TTK all + ADS', 'TTK all RedSec 140', 'TTK all Redsec 180', 'Headshot TTK']
    
    sheetsToProcess.forEach(sheetName => {
        const match = wb.SheetNames.find(s => s.toLowerCase().trim() === sheetName.toLowerCase().trim())
        if (!match) return
        const sheet = wb.Sheets[match]
        const json = XLSX.utils.sheet_to_json(sheet, { header: 1 })
        if (json.length < 2) return

        let startRow = 0
        for (let i = 0; i < Math.min(json.length, 5); i++) {
            const row = json[i]
            if (!row || row.length < 2) continue
            const hasDistCols = row.slice(1).some(h => isDistanceColumn(h))
            if (hasDistCols) { startRow = i; break }
        }

        const headers = json[startRow] || []
        const distanceCols = []
        headers.forEach((h, i) => { if (i > 0 && isDistanceColumn(h)) distanceCols.push({ idx: i, dist: Number(String(h).trim()) }) })

        const rows = json.slice(startRow + 1).filter(r => r && r.length > 0)
        rows.forEach(row => {
            const name = String(row[0] || '').trim()
            if (!name) return
            const matched = Object.keys(WEAPON_CLASS_MAP).find(n => n.toLowerCase() === name.toLowerCase())
            if (!matched) return
            if (!excelWeaponData[matched]) excelWeaponData[matched] = {}
            
            const ttkByDist = {}
            distanceCols.forEach(dc => {
                const val = parseFloat(row[dc.idx])
                if (!isNaN(val) && val > 0) ttkByDist[dc.dist] = val
            })
            if (Object.keys(ttkByDist).length > 0) {
                excelWeaponData[matched][sheetName] = ttkByDist
            }
        })
    })
}

function getWeaponExcelContext(weaponName) {
    const data = excelWeaponData[weaponName]
    if (!data) return ''
    let ctx = `## DADOS EXCEL - ${weaponName}\n`
    Object.entries(data).forEach(([sheet, distData]) => {
        const entries = Object.entries(distData).slice(0, 5)
        ctx += `${sheet}: ${entries.map(([d, v]) => `${d}m=${v}ms`).join(', ')}\n`
    })
    return ctx
}

function getWeaponImageContext(weaponName) {
    const classe = getWeaponClass(weaponName)
    if (!classe) return ''
    const img = imagensArmas[classe] && imagensArmas[classe][weaponName]
    return img || ''
}

const COLOR_SHEETS = [
    'TTK class', 'TTK all', 'TTK all + ADS',
    'TTK all RedSec 140', 'TTK all Redsec 180',
    'Headshot TTK', 'Headshot Stats 1.5', 'Headshot TTK 1.5',
    'Headshot Stats 1.7', 'Headshot TTK 1.7'
]

const SHEET_MAP = {
    'TTK class': 'TTK class',
    'TTK class graph': 'TTK class graph',
    'TTK all': 'TTK all',
    'TTK all + ADS': 'TTK all + ADS',
    'Stats RedSec armor': 'Stats RedSec armor',
    'TTK all RedSec 140': 'TTK all RedSec 140',
    'TTK all Redsec 180': 'TTK all RedSec 180',
    'Headshot TTK': 'Headshot TTK',
    'Headshot Stats 1.5': 'Headshot Stats 1.5',
    'Headshot TTK 1.5': 'Headshot TTK 1.5',
    'Headshot Stats 1.7': 'Headshot Stats 1.75',
    'Headshot TTK 1.7': 'Headshot TTK 1.75'
}

function getTTKColor(val, colMin) {
    const diff = val - colMin
    if (diff <= 0)   return 'ttk-bucket-best'
    if (diff <= 50)  return 'ttk-bucket-50'
    if (diff <= 100) return 'ttk-bucket-100'
    if (diff <= 150) return 'ttk-bucket-150'
    if (diff <= 200) return 'ttk-bucket-200'
    if (diff <= 250) return 'ttk-bucket-250'
    if (diff <= 300) return 'ttk-bucket-300'
    if (diff <= 350) return 'ttk-bucket-350'
    if (diff <= 400) return 'ttk-bucket-400'
    if (diff <= 450) return 'ttk-bucket-450'
    return 'ttk-bucket-overflow'
}

function isNumericCell(v) {
    const n = parseFloat(v)
    return !isNaN(n) && isFinite(n)
}

const CLASS_COLORS = {
    'Fuzil de Assalto': '#ff6384',
    'Carabinas': '#36a2eb',
    'SMT': '#ffce56',
    'DMR': '#4bc0c0',
    'ML': '#9966ff',
    'Fuzil de Precisão': '#ff9f40'
}

const CLASS_COLOR_LIST = ['#ff6384', '#36a2eb', '#ffce56', '#4bc0c0', '#9966ff', '#ff9f40']

const WEAPON_CLASS_MAP = {
    'NVO-228E': 'Fuzil de Assalto', 'TR-7': 'Fuzil de Assalto', 'VCR-2': 'Fuzil de Assalto', 'VSR-2': 'Fuzil de Assalto', 'M433': 'Fuzil de Assalto',
    'B36A4': 'Fuzil de Assalto', 'SOR-556 MK2': 'Fuzil de Assalto', 'AK4D': 'Fuzil de Assalto', 'KORD 6P67': 'Fuzil de Assalto', 'L85A3': 'Fuzil de Assalto', 'M16A4': 'Fuzil de Assalto',
    'M4A1': 'Carabinas', 'M277': 'Carabinas', 'AK-205': 'Carabinas', 'M417 A2': 'Carabinas', 'GRT-BC': 'Carabinas', 'QBZ-192': 'Carabinas', 'SG 553R': 'Carabinas', 'SOR-300SC': 'Carabinas',
    'SGX': 'SMT', 'PW5A3': 'SMT', 'MP5A3': 'SMT', 'PW7A2': 'SMT', 'UMG-40': 'SMT', 'USG-90': 'SMT', 'KV9': 'SMT', 'SCW-10': 'SMT', 'SL9': 'SMT', 'CZ3A1': 'SMT', 'CZEA1': 'SMT', 'PP-19': 'SMT',
    'SVDM': 'DMR',
    'L110': 'ML', 'DRS-IAR': 'ML', 'DRS-AIR': 'ML', 'M/60': 'ML', 'RPKM': 'ML', 'RPK-74M': 'ML', 'M123K': 'ML', 'M250': 'ML', 'KTS100 MK8': 'ML', 'KTS-100': 'ML', 'M240L': 'ML', 'M121 A2': 'ML',
    'M2010 ESR': 'Fuzil de Precisão'
}

let currentGraphClass = 'all'

const EXCEL_TO_PORTUGUESE_CLASS = {
    'ASSAULT': 'Fuzil de Assalto',
    'ASSAULT RIFLES': 'Fuzil de Assalto',
    'FUZIL DE ASSALTO': 'Fuzil de Assalto',
    'CARBINES': 'Carabinas',
    'CARABINAS': 'Carabinas',
    'SMGS': 'SMT',
    'SMT': 'SMT',
    'SUBMACHINE GUNS': 'SMT',
    'DMR': 'DMR',
    'DESIGNATED MARKSMAN RIFLE': 'DMR',
    'LMGS': 'ML',
    'ML': 'ML',
    'LIGHT MACHINE GUNS': 'ML',
    'SNIPER RIFLES': 'Fuzil de Precisão',
    'FUZIL DE PRECISÃO': 'Fuzil de Precisão',
    'PRECISAO': 'Fuzil de Precisão'
}

const ttkGraphClassSelector = document.getElementById('ttkGraphClassSelector')
const ttkGraphClassBtns = document.querySelectorAll('.ttk-graph-class-btn')

if (ttkGraphClassBtns) {
    ttkGraphClassBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            ttkGraphClassBtns.forEach(b => b.classList.remove('active'))
            btn.classList.add('active')
            currentGraphClass = btn.getAttribute('data-class')
            if (ttkWorkbook && currentTTKSheet === 'TTK class graph') {
                renderTTKGraph('TTK class graph')
            }
        })
    })
}

if (ttkFileInput) {
    ttkFileInput.addEventListener('change', (e) => {
        const file = e.target.files[0]
        if (!file) return

        const reader = new FileReader()
        reader.onload = (ev) => {
            const data = new Uint8Array(ev.target.result)
            ttkWorkbook = XLSX.read(data, { type: 'array' })
            renderTTKView(currentTTKSheet)
            ttkUpload.style.display = 'none'
        }
        reader.readAsArrayBuffer(file)
    })
}

ttkSheetBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        ttkSheetBtns.forEach(b => b.classList.remove('active'))
        btn.classList.add('active')
        currentTTKSheet = btn.getAttribute('data-sheet')
        if (ttkWorkbook) {
            renderTTKView(currentTTKSheet)
        }
    })
})

function renderTTKView(sheetName) {
    if (!ttkWorkbook) return

    ttkColorLegend.style.display = 'none'
    ttkTableContainer.style.display = 'none'
    ttkChartContainer.style.display = 'none'
    ttkGraphClassSelector.style.display = 'none'

    if (sheetName === 'TTK class graph') {
        ttkGraphClassSelector.style.display = 'flex'
        renderTTKGraph(sheetName)
    } else {
        renderTTKSheet(sheetName)
    }
}

function isDistanceColumn(header) {
    if (header == null) return false
    const s = String(header).trim()
    if (s === '') return false
    const n = Number(s)
    return !isNaN(n) && isFinite(n) && n >= 0 && n <= 200
}

function renderTTKSheet(sheetName) {
    if (!ttkWorkbook) return

    const sheetNames = ttkWorkbook.SheetNames
    const mappedName = SHEET_MAP[sheetName] || sheetName
    const match = sheetNames.find(s => s.toLowerCase().trim() === mappedName.toLowerCase().trim())

    if (!match) {
        ttkThead.innerHTML = ''
        ttkTbody.innerHTML = `<tr><td style="padding:1rem;color:#ff1744;text-align:center;">Aba "${mappedName}" não encontrada. Abas disponíveis: ${sheetNames.join(', ')}</td></tr>`
        ttkSheetLabel.textContent = sheetName
        ttkTableContainer.style.display = 'block'
        return
    }

    const sheet = ttkWorkbook.Sheets[match]
    const json = XLSX.utils.sheet_to_json(sheet, { header: 1 })

    if (json.length === 0) {
        ttkThead.innerHTML = ''
        ttkTbody.innerHTML = `<tr><td style="padding:1rem;color:#849495;text-align:center;">Aba vazia.</td></tr>`
        ttkSheetLabel.textContent = sheetName
        ttkTableContainer.style.display = 'block'
        return
    }

    const HEADER_KEYWORDS = ['ads', 'reload', 'velocity', 'mag', 'rof', 'dmg', 'headshot', 'hdmg', 'stk', 'weapon', 'nome', 'arma', 'classe', 'range', 'dist']
    let startRow = -1
    for (let i = 0; i < Math.min(json.length, 5); i++) {
        const row = json[i]
        if (!row || row.length < 2) continue
        let keywordHits = 0
        let distanceHits = 0
        for (let j = 0; j < row.length; j++) {
            const cell = String(row[j] || '').toLowerCase().trim()
            if (cell === '') continue
            if (HEADER_KEYWORDS.some(kw => cell === kw)) keywordHits++
            if (j > 0 && isDistanceColumn(row[j])) distanceHits++
        }
        if (keywordHits >= 3 || distanceHits >= 3) {
            startRow = i
            break
        }
    }
    if (startRow === -1) startRow = 0

    const headers = json[startRow] || []
    const rows = json.slice(startRow + 1).filter(r => r && r.length > 0)

    ttkSheetLabel.textContent = sheetName

    const distanceCols = new Set()
    headers.forEach((h, i) => {
        if (i > 0 && isDistanceColumn(h)) {
            distanceCols.add(i)
        }
    })

    let theadHTML = '<tr>'
    headers.forEach((h, i) => {
        const cls = distanceCols.has(i) ? ' class="ttk-th-distance"' : ''
        theadHTML += `<th${cls}>${h != null ? h : (i === 0 ? 'WEAPON' : `COL_${i}`)}</th>`
    })
    theadHTML += '</tr>'
    ttkThead.innerHTML = theadHTML

    const shouldColor = COLOR_SHEETS.includes(sheetName)
    const isColored = shouldColor && distanceCols.size > 0

    if (isColored) {
        ttkColorLegend.style.display = 'flex'
    }

    let colMinMax = {}
    if (isColored) {
        for (const col of distanceCols) {
            let min = Infinity, max = -Infinity
            let hasData = false
            for (const row of rows) {
                const val = parseFloat(row[col])
                if (isNumericCell(row[col]) && val > 0) {
                    hasData = true
                    if (val < min) min = val
                    if (val > max) max = val
                }
            }
            if (hasData) {
                colMinMax[col] = { min, max }
            }
        }
    }

    let tbodyHTML = ''
    for (const row of rows) {
        tbodyHTML += '<tr>'
        row.forEach((cell, col) => {
            let cellStr = cell != null ? String(cell) : ''
            if (isColored && distanceCols.has(col) && colMinMax[col] && isNumericCell(cell)) {
                const val = parseFloat(cell)
                if (val > 0) {
                    const cls = getTTKColor(val, colMinMax[col].min)
                    tbodyHTML += `<td class="${cls}">${cellStr}</td>`
                } else {
                    tbodyHTML += `<td>${cellStr}</td>`
                }
            } else if (col === 0) {
                tbodyHTML += `<td class="ttk-weapon-name">${cellStr}</td>`
            } else {
                tbodyHTML += `<td>${cellStr}</td>`
            }
        })
        tbodyHTML += '</tr>'
    }
    ttkTbody.innerHTML = tbodyHTML
    ttkTableContainer.style.display = 'block'
}

function ensureChartCanvas() {
    if (!ttkChartContainer || !ttkChartCanvas) return
    if (!ttkChartContainer.contains(ttkChartCanvas)) {
        ttkChartContainer.replaceChildren(ttkChartCanvas)
    }
}

function renderTTKGraph(sheetName) {
    if (!ttkWorkbook) return

    ensureChartCanvas()

    if (ttkChartInstance) {
        ttkChartInstance.destroy()
        ttkChartInstance = null
    }

    const sheetNames = ttkWorkbook.SheetNames

    let graphSourceSheet = null
    const graphCandidate = sheetNames.find(s => s.toLowerCase().trim() === 'ttk class graph')
    if (graphCandidate) {
        graphSourceSheet = graphCandidate
    } else {
        graphSourceSheet = sheetNames.find(s => s.toLowerCase().trim() === 'ttk class')
    }

    if (!graphSourceSheet) {
        graphSourceSheet = sheetNames.find(s => s.toLowerCase().trim().includes('graph'))
    }

    if (!graphSourceSheet) {
        ttkGraphError.textContent = `Aba de gráfico não encontrada. Abas: ${sheetNames.join(', ')}`
        ttkGraphError.style.display = 'block'
        ttkChartContainer.style.display = 'block'
        return
    }

    const sheet = ttkWorkbook.Sheets[graphSourceSheet]
    const json = XLSX.utils.sheet_to_json(sheet, { header: 1 })

    if (json.length < 3) {
        ttkGraphError.textContent = 'Dados insuficientes para o gráfico.'
        ttkGraphError.style.display = 'block'
        ttkChartContainer.style.display = 'block'
        return
    }

    const HEADER_KEYWORDS_GRAPH = ['ads', 'reload', 'velocity', 'mag', 'rof', 'dmg', 'headshot', 'hdmg', 'stk', 'weapon', 'nome', 'arma', 'classe', 'range', 'dist']
    let startRow = -1
    for (let i = 0; i < Math.min(json.length, 5); i++) {
        const row = json[i]
        if (!row || row.length < 2) continue
        let keywordHits = 0
        let distanceHits = 0
        for (let j = 0; j < row.length; j++) {
            const cell = String(row[j] || '').toLowerCase().trim()
            if (cell === '') continue
            if (HEADER_KEYWORDS_GRAPH.some(kw => cell === kw)) keywordHits++
            if (j > 0 && isDistanceColumn(row[j])) distanceHits++
        }
        if (keywordHits >= 3 || distanceHits >= 3) {
            startRow = i
            break
        }
    }
    if (startRow === -1) startRow = 0

    const headers = json[startRow] || []
    const rawRows = json.slice(startRow + 1).filter(r => r && r.length > 0)

    const distanceColIndices = []
    const distanceLabels = []
    headers.forEach((h, i) => {
        if (i > 0 && isDistanceColumn(h)) {
            distanceColIndices.push(i)
            distanceLabels.push(Number(String(h).trim()))
        }
    })

    if (distanceColIndices.length === 0) {
        ttkGraphError.textContent = 'Nenhuma coluna de distância encontrada.'
        ttkGraphError.style.display = 'block'
        ttkChartContainer.style.display = 'block'
        return
    }

    const CLASS_HEADER_NAMES = ['assault', 'carbines', 'carabina', 'smt', 'smg', 'dmr', 'ml', 'lmg', 'fuzil de precis', 'sniper', 'precision']

    const EXACT_WEAPON_NAMES = Object.keys(WEAPON_CLASS_MAP)

    function findWeaponMatch(cellText) {
        const lower = cellText.toLowerCase().trim()
        // Exact match
        const exact = EXACT_WEAPON_NAMES.find(n => n.toLowerCase() === lower)
        if (exact) return exact
        // Partial match (cell contains weapon name or vice versa)
        const partial = EXACT_WEAPON_NAMES.find(n => {
            const nl = n.toLowerCase()
            return lower.includes(nl) || nl.includes(lower)
        })
        if (partial) return partial
        // Match ignoring dashes/spaces
        const normalized = lower.replace(/[\s\-]/g, '')
        const fuzzy = EXACT_WEAPON_NAMES.find(n => n.toLowerCase().replace(/[\s\-]/g, '') === normalized)
        return fuzzy || null
    }

    const weaponBlocks = []
    let currentClass = 'Geral'
    for (const row of rawRows) {
        const firstCell = String(row[0] || '').toLowerCase().trim()
        if (firstCell === '') continue
        if (CLASS_HEADER_NAMES.some(ch => firstCell.includes(ch))) {
            currentClass = String(row[0] || '').trim()
            continue
        }
        const weaponName = String(row[0] || '').trim()
        if (weaponName === '' || HEADER_KEYWORDS_GRAPH.some(kw => firstCell === kw)) continue

        const matchedWeapon = findWeaponMatch(firstCell)
        if (!matchedWeapon) continue

        const ttkValues = []
        for (const ci of distanceColIndices) {
            const val = parseFloat(row[ci])
            ttkValues.push(isNumericCell(row[ci]) && val > 0 ? val : null)
        }
        if (ttkValues.some(v => v !== null)) {
            weaponBlocks.push({ name: matchedWeapon, cls: currentClass, values: ttkValues })
        }
    }

    let filteredWeapons = weaponBlocks
    if (currentGraphClass !== 'all') {
        filteredWeapons = weaponBlocks.filter(w => {
            const mappedClass = EXCEL_TO_PORTUGUESE_CLASS[w.cls.toUpperCase()] || EXCEL_TO_PORTUGUESE_CLASS[w.cls] || w.cls
            return mappedClass === currentGraphClass
        })
    }

    if (filteredWeapons.length === 0) {
        const debugNames = rawRows.slice(0, 10).map(r => String(r[0] || '').trim()).filter(s => s).join(', ')
        ttkGraphError.textContent = `Nenhuma arma encontrada para "${currentGraphClass}". Armas detectadas: ${debugNames}`
        ttkGraphError.style.display = 'block'
        ttkChartContainer.style.display = 'block'
        return
    }

    const WEAPON_LINE_COLORS = [
        '#ff6384', '#36a2eb', '#ffce56', '#4bc0c0', '#9966ff', '#ff9f40',
        '#e6194b', '#3cb44b', '#ffe119', '#4363d8', '#f58231', '#911eb4',
        '#42d4f4', '#f032e6', '#bfef45', '#fabed4', '#469990', '#dcbeff',
        '#9A6324', '#fffac8', '#800000', '#aaffc3', '#808000', '#ffd8b1'
    ]

    const datasets = filteredWeapons.map((w, idx) => {
        const weaponClass = WEAPON_CLASS_MAP[w.name]
        const color = weaponClass && CLASS_COLORS[weaponClass]
            ? CLASS_COLORS[weaponClass]
            : WEAPON_LINE_COLORS[idx % WEAPON_LINE_COLORS.length]

        const data = w.values.map((v, i) => v !== null ? { x: distanceLabels[i], y: v } : null).filter(Boolean)

        return {
            label: w.name,
            data: data,
            borderColor: color,
            backgroundColor: color + '33',
            borderWidth: 2,
            tension: 0.3,
            pointRadius: 4,
            pointHoverRadius: 6,
            fill: false
        }
    }).filter(ds => ds.data.length > 1)

    if (datasets.length === 0) {
        ttkGraphError.textContent = 'Dados insuficientes para gerar gráfico.'
        ttkGraphError.style.display = 'block'
        ttkChartContainer.style.display = 'block'
        return
    }

    ensureChartCanvas()
    ttkGraphError.style.display = 'none'

    const ctx = ttkChartCanvas.getContext('2d')
    ttkChartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            datasets: datasets
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                mode: 'index',
                intersect: false
            },
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: {
                        color: '#b9cacb',
                        font: { family: 'Space Mono', size: 10 },
                        padding: 16,
                        usePointStyle: true,
                        pointStyle: 'circle'
                    }
                },
                tooltip: {
                    backgroundColor: '#1c1b1c',
                    titleColor: '#00dbe9',
                    bodyColor: '#e5e2e3',
                    borderColor: '#3b494b',
                    borderWidth: 1,
                    padding: 10,
                    bodyFont: { family: 'Space Mono', size: 11 },
                    titleFont: { family: 'Space Mono', size: 10 },
                    callbacks: {
                        title: function(items) {
                            return items.length ? `Distância: ${items[0].parsed.x}m` : ''
                        },
                        label: function(item) {
                            return `${item.dataset.label}: ${item.parsed.y} ms`
                        }
                    }
                }
            },
            scales: {
                x: {
                    type: 'linear',
                    title: {
                        display: true,
                        text: 'DISTÂNCIA (m)',
                        color: '#849495',
                        font: { family: 'Space Mono', size: 11 }
                    },
                    grid: { color: 'rgba(59,73,75,0.3)' },
                    ticks: { color: '#849495', font: { family: 'Space Mono', size: 10 } }
                },
                y: {
                    title: {
                        display: true,
                        text: 'TIME-TO-KILL (ms)',
                        color: '#849495',
                        font: { family: 'Space Mono', size: 11 }
                    },
                    grid: { color: 'rgba(59,73,75,0.3)' },
                    ticks: { color: '#849495', font: { family: 'Space Mono', size: 10 } },
                    reverse: false
                }
            }
        }
    })

    ttkChartContainer.style.display = 'block'
}


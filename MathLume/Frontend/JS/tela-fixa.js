/* =====================================================
   TELA DO MINI-GAME FIXA (par do CSS/minigamemat-tela-fixa.css)
   Mede o menu, a tela de resultado e o painel de configurações.
   Se o conteúdo for maior que a janela, diminui tudo na mesma
   proporção (variável --ml-fit) para caber sem rolar — assim o
   botão Sair fica sempre visível, em qualquer monitor e tema.
   ===================================================== */
(function () {
  if (!(window.CSS && CSS.supports && CSS.supports("zoom", "1"))) return;

  var MINIMO = 0.4; // nunca diminui abaixo de 40%
  var alvos = ["menuScreen", "resultScreen"]
    .map(function (id) { return document.getElementById(id); })
    .concat([document.querySelector(".settings-content")])
    .filter(Boolean);

  function visivel(el) {
    return !el.classList.contains("hidden") && el.offsetParent !== null;
  }

  // Altura que o conteúdo precisa. O conteúdo é alinhado ao topo só durante a
  // medição, para que nada que "vaze" para cima fique de fora da conta.
  function alturaNecessaria(el) {
    var antes = el.style.justifyContent;
    el.style.justifyContent = "flex-start";
    var h = el.scrollHeight;
    el.style.justifyContent = antes;
    return h;
  }

  // Marca os itens que de fato ocupam espaço na tela. Um grupo com
  // display:contents não tem caixa própria, então marcamos os filhos dele.
  function marcarItens(pai) {
    Array.prototype.forEach.call(pai.children, function (filho) {
      var cs = getComputedStyle(filho);
      if (cs.display === "contents") return marcarItens(filho);
      if (cs.display === "none" || cs.position === "absolute" || cs.position === "fixed") return;
      if (!filho.classList.contains("ml-fit-item")) filho.classList.add("ml-fit-item");
    });
  }

  function ajustar(el) {
    if (!visivel(el)) return;
    marcarItens(el);
    el.style.setProperty("--ml-fit", "1");
    el.style.removeProperty("overflow-y");
    var fit = 1;
    // Repete algumas vezes: espaçamentos e margens da tela não diminuem junto
    for (var i = 0; i < 6; i++) {
      var disponivel = el.clientHeight;
      var total = alturaNecessaria(el);
      if (total <= disponivel + 1) break;
      fit = Math.max(MINIMO, fit * (disponivel / total) - 0.005);
      el.style.setProperty("--ml-fit", fit.toFixed(3));
      if (fit === MINIMO) break;
    }
    // Janela minúscula: nem a 40% cabe. Em vez de deixar algo inacessível,
    // libera a rolagem só nesse caso extremo.
    if (alturaNecessaria(el) > el.clientHeight + 1) el.style.setProperty("overflow-y", "auto", "important");
  }

  var agendado = false;
  function ajustarTudo() {
    if (agendado) return;
    agendado = true;
    requestAnimationFrame(function () {
      agendado = false;
      alvos.forEach(ajustar);
    });
  }

  // Quando a janela muda de tamanho (outro monitor, zoom do navegador, celular girando)
  window.addEventListener("resize", ajustarTudo);
  window.addEventListener("orientationchange", ajustarTudo);
  if (window.visualViewport) window.visualViewport.addEventListener("resize", ajustarTudo);

  // Quando uma tela aparece/some ou o conteúdo muda (boosters, "Tem certeza que deseja sair?", etc.)
  var observador = new MutationObserver(ajustarTudo);
  alvos.forEach(function (el) {
    observador.observe(el, { attributes: true, attributeFilter: ["class", "hidden"], childList: true, subtree: true, characterData: true });
  });
  var painel = document.getElementById("settingsPanel");
  if (painel) observador.observe(painel, { attributes: true, attributeFilter: ["class"] });

  // Depois que fontes e imagens carregam, o tamanho muda — mede de novo
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(ajustarTudo);
  window.addEventListener("load", ajustarTudo);
  ajustarTudo();
})();

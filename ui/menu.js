// Il menu in cima allo schermo, solo sul Mac. L'ordine delle voci è quello di `VOCI` in src/main.rs.
import { MAC } from "./sistema.js";
export const MENU = {
  en: ["About Postilla", "Settings…", "Services", "Hide Postilla", "Hide Others", "Show All", "Quit Postilla", "File", "Open…", "Save", "Save As…", "Print…", "Close Tab", "Edit", "Undo", "Redo", "Cut", "Copy", "Paste", "Select All", "Window", "Minimize", "Zoom", "Enter Full Screen"],
  it: ["Informazioni su Postilla", "Impostazioni…", "Servizi", "Nascondi Postilla", "Nascondi altre", "Mostra tutte", "Esci da Postilla", "File", "Apri…", "Salva", "Salva con nome…", "Stampa…", "Chiudi scheda", "Modifica", "Annulla", "Ripristina", "Taglia", "Copia", "Incolla", "Seleziona tutto", "Finestra", "Contrai", "Ridimensiona", "Attiva modalità a tutto schermo"],
  es: ["Acerca de Postilla", "Ajustes…", "Servicios", "Ocultar Postilla", "Ocultar otros", "Mostrar todo", "Salir de Postilla", "Archivo", "Abrir…", "Guardar", "Guardar como…", "Imprimir…", "Cerrar pestaña", "Edición", "Deshacer", "Rehacer", "Cortar", "Copiar", "Pegar", "Seleccionar todo", "Ventana", "Minimizar", "Zoom", "Usar pantalla completa"],
  pt: ["Sobre o Postilla", "Ajustes…", "Serviços", "Ocultar Postilla", "Ocultar Outros", "Mostrar Tudo", "Encerrar Postilla", "Arquivo", "Abrir…", "Salvar", "Salvar Como…", "Imprimir…", "Fechar Aba", "Editar", "Desfazer", "Refazer", "Cortar", "Copiar", "Colar", "Selecionar Tudo", "Janela", "Minimizar", "Zoom", "Entrar em Tela Cheia"],
  "pt-PT": ["Acerca do Postilla", "Definições…", "Serviços", "Ocultar Postilla", "Ocultar outras", "Mostrar tudo", "Sair do Postilla", "Ficheiro", "Abrir…", "Guardar", "Guardar como…", "Imprimir…", "Fechar separador", "Edição", "Desfazer", "Refazer", "Cortar", "Copiar", "Colar", "Selecionar tudo", "Janela", "Minimizar", "Zoom", "Entrar em ecrã completo"],
  fr: ["À propos de Postilla", "Réglages…", "Services", "Masquer Postilla", "Masquer les autres", "Tout afficher", "Quitter Postilla", "Fichier", "Ouvrir…", "Enregistrer", "Enregistrer sous…", "Imprimer…", "Fermer l'onglet", "Édition", "Annuler", "Rétablir", "Couper", "Copier", "Coller", "Tout sélectionner", "Fenêtre", "Placer dans le Dock", "Réduire/agrandir", "Activer le mode plein écran"],
  de: ["Über Postilla", "Einstellungen …", "Dienste", "Postilla ausblenden", "Andere ausblenden", "Alle einblenden", "Postilla beenden", "Ablage", "Öffnen …", "Sichern", "Sichern unter …", "Drucken …", "Tab schließen", "Bearbeiten", "Widerrufen", "Wiederholen", "Ausschneiden", "Kopieren", "Einsetzen", "Alles auswählen", "Fenster", "Im Dock ablegen", "Zoomen", "Vollbildmodus ein"],
  zh: ["关于 Postilla", "设置…", "服务", "隐藏 Postilla", "隐藏其他", "全部显示", "退出 Postilla", "文件", "打开…", "保存", "另存为…", "打印…", "关闭标签页", "编辑", "撤销", "重做", "剪切", "拷贝", "粘贴", "全选", "窗口", "最小化", "缩放", "进入全屏幕"],
  ja: ["Postilla について", "設定…", "サービス", "Postilla を隠す", "ほかを隠す", "すべてを表示", "Postilla を終了", "ファイル", "開く…", "保存", "別名で保存…", "プリント…", "タブを閉じる", "編集", "取り消す", "やり直す", "カット", "コピー", "ペースト", "すべてを選択", "ウインドウ", "しまう", "拡大／縮小", "フルスクリーンにする"],
  ko: ["Postilla에 관하여", "설정…", "서비스", "Postilla 가리기", "기타 가리기", "모두 보기", "Postilla 종료", "파일", "열기…", "저장", "별도 저장…", "프린트…", "탭 닫기", "편집", "실행 취소", "실행 복귀", "오려두기", "복사하기", "붙여넣기", "전체 선택", "윈도우", "최소화", "확대/축소", "전체 화면 시작"],
};
/** `azioni`: che cosa fanno le voci di Postilla; le altre sono del sistema. */
export function avvia(lingua, azioni) {
  if (!MAC) return;
  window.__TAURI__.core.invoke("menu", { voci: MENU[lingua] }).catch(() => {}); // resta quello in inglese
  window.__TAURI__.event.listen("menu", e => azioni[e.payload]?.());
}

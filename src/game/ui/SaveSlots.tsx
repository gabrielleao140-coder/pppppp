import { useEffect, useState, type FormEvent } from "react";
import {
  Check,
  Copy,
  Download,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatStars } from "../progress";
import { MAX_SAVES } from "../saves";
import { useUI } from "../store";

function formatLastUsed(ts: number): string {
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(ts));
  } catch {
    return "agora";
  }
}

export function SaveSlots() {
  const screen = useUI((s) => s.screen);
  const onlineRole = useUI((s) => s.onlineRole);
  const trainingMode = useUI((s) => s.trainingMode);
  const saveSelectorOpen = useUI((s) => s.saveSelectorOpen);
  const saves = useUI((s) => s.saves);
  const storageUnavailable = useUI((s) => s.storageUnavailable);
  const closeSaveSelector = useUI((s) => s.closeSaveSelector);
  const selectSave = useUI((s) => s.selectSave);
  const createSave = useUI((s) => s.createSave);
  const renameSave = useUI((s) => s.renameSave);
  const deleteSave = useUI((s) => s.deleteSave);
  const resetSave = useUI((s) => s.resetSave);
  const exportSave = useUI((s) => s.exportSave);
  const importSave = useUI((s) => s.importSave);

  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [importCode, setImportCode] = useState("");
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackInfo, setFeedbackInfo] = useState<string | null>(null);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");

  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");

  const [resettingId, setResettingId] = useState<string | null>(null);

  const [exportedId, setExportedId] = useState<string | null>(null);
  const [exportedCode, setExportedCode] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const visible = saveSelectorOpen && screen === "menu" && !onlineRole && !trainingMode;

  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeSaveSelector();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible, closeSaveSelector]);

  if (!visible) return null;

  const resetSubForms = () => {
    setFeedbackError(null);
    setFeedbackInfo(null);
    setRenamingId(null);
    setDeletingId(null);
    setResettingId(null);
    setExportedId(null);
  };

  const handlePlay = (id: string) => {
    resetSubForms();
    const res = selectSave(id);
    if (!res.ok) setFeedbackError(res.error);
  };

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFeedbackError(null);
    setFeedbackInfo(null);
    const res = createSave(newName);
    if (!res.ok) {
      setFeedbackError(res.error);
      return;
    }
    setNewName("");
    setNewOpen(false);
  };

  const handleImportSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFeedbackError(null);
    setFeedbackInfo(null);
    const res = importSave(importCode);
    if (!res.ok) {
      setFeedbackError(res.error);
      return;
    }
    setImportCode("");
    setImportOpen(false);
    setFeedbackInfo(`Save "${res.data.nome}" importado com sucesso.`);
  };

  const handleRenameSubmit = (e: FormEvent, id: string) => {
    e.preventDefault();
    setFeedbackError(null);
    setFeedbackInfo(null);
    const res = renameSave(id, renameText);
    if (!res.ok) {
      setFeedbackError(res.error);
      return;
    }
    setRenamingId(null);
    setRenameText("");
  };

  const handleDeleteSubmit = (e: FormEvent, id: string) => {
    e.preventDefault();
    setFeedbackError(null);
    setFeedbackInfo(null);
    const res = deleteSave(id, deleteConfirmText);
    if (!res.ok) {
      setFeedbackError(res.error);
      return;
    }
    setDeletingId(null);
    setDeleteConfirmText("");
    setFeedbackInfo("Save excluído.");
  };

  const handleResetConfirm = (id: string) => {
    setFeedbackError(null);
    setFeedbackInfo(null);
    const res = resetSave(id);
    if (!res.ok) {
      setFeedbackError(res.error);
      return;
    }
    setResettingId(null);
    setFeedbackInfo("Save zerado com sucesso.");
  };

  const handleExport = (id: string) => {
    resetSubForms();
    const res = exportSave(id);
    if (!res.ok) {
      setFeedbackError(res.error);
      return;
    }
    setExportedId(id);
    setExportedCode(res.data);
    setCopiedId(null);
  };

  const handleCopy = async (id: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(id);
    } catch {
      setFeedbackInfo("Copie o código manualmente na caixa abaixo.");
    }
  };

  const atLimit = saves.length >= MAX_SAVES;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-slots-title"
      className="fixed inset-0 z-50 overflow-y-auto bg-background/95 px-4 py-8 backdrop-blur-sm"
    >
      <div className="mx-auto max-w-4xl space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.25em] text-primary">
              Perfis de progresso · {saves.length}/{MAX_SAVES} saves
            </p>
            <h2
              id="save-slots-title"
              className="font-display text-4xl font-black uppercase md:text-5xl"
            >
              Quem vai jogar?
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={atLimit}
              onClick={() => {
                resetSubForms();
                setImportOpen(false);
                setNewOpen((v) => !v);
              }}
            >
              <Plus className="h-4 w-4" /> Novo jogo
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={atLimit}
              onClick={() => {
                resetSubForms();
                setNewOpen(false);
                setImportOpen((v) => !v);
              }}
            >
              <Upload className="h-4 w-4" /> Importar código
            </Button>
            <Button type="button" variant="ghost" onClick={closeSaveSelector}>
              <X className="h-4 w-4" /> Voltar
            </Button>
          </div>
        </header>

        {storageUnavailable && (
          <p
            role="status"
            className="rounded-md border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-xs text-foreground"
          >
            Armazenamento local indisponível: os saves estão operando em memória e não ficarão
            gravados ao fechar o navegador.
          </p>
        )}

        {atLimit && (
          <p className="text-xs text-muted-foreground">
            Limite de {MAX_SAVES} saves atingido. Exclua um save para criar ou importar outro.
          </p>
        )}

        {feedbackError && (
          <p
            role="alert"
            className="rounded-md border border-destructive/60 bg-destructive/15 px-3 py-2 text-sm text-destructive"
          >
            {feedbackError}
          </p>
        )}

        {feedbackInfo && (
          <p
            role="status"
            className="rounded-md border border-primary/40 bg-primary/10 px-3 py-2 text-sm text-foreground"
          >
            {feedbackInfo}
          </p>
        )}

        {newOpen && (
          <form onSubmit={handleCreateSubmit} className="plate space-y-3 rounded-md p-4">
            <div className="font-display text-xl font-bold uppercase">Criar novo save</div>
            <label className="block text-sm font-semibold text-muted-foreground">
              Nome do jogador ou perfil
              <input
                aria-label="Nome do novo save"
                className="mt-1 w-full rounded-md border border-input bg-background/80 px-3 py-2 text-foreground"
                maxLength={24}
                placeholder="Ex.: Ana, Turno B..."
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                autoFocus
              />
            </label>
            <p className="text-xs text-muted-foreground">
              Começa do zero (0 TurnoCoins, melhorias zeradas, apenas a Fase 1 liberada), mantendo
              só as configurações gráficas deste aparelho.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="submit">Criar e jogar</Button>
              <Button type="button" variant="ghost" onClick={() => setNewOpen(false)}>
                Cancelar
              </Button>
            </div>
          </form>
        )}

        {importOpen && (
          <form onSubmit={handleImportSubmit} className="plate space-y-3 rounded-md p-4">
            <div className="font-display text-xl font-bold uppercase">Importar save</div>
            <label className="block text-sm font-semibold text-muted-foreground">
              Código exportado
              <textarea
                aria-label="Código do save para importar"
                rows={3}
                className="mt-1 w-full rounded-md border border-input bg-background/80 px-3 py-2 font-mono text-xs text-foreground"
                placeholder="Cole aqui o código exportado..."
                value={importCode}
                onChange={(e) => setImportCode(e.target.value)}
                autoFocus
              />
            </label>
            <p className="text-xs text-muted-foreground">
              Cria um novo save separado sem sobrescrever nenhum perfil existente.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="submit">Importar</Button>
              <Button type="button" variant="ghost" onClick={() => setImportOpen(false)}>
                Cancelar
              </Button>
            </div>
          </form>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          {saves.map((save) => {
            const isRenaming = renamingId === save.id;
            const isDeleting = deletingId === save.id;
            const isResetting = resettingId === save.id;
            const isExported = exportedId === save.id;
            const canDelete = saves.length > 1;

            return (
              <article
                key={save.id}
                className={`plate flex flex-col justify-between gap-3 rounded-md p-4 ${
                  save.active ? "ring-2 ring-primary" : ""
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-display text-2xl font-black uppercase text-foreground">
                      {save.nome}
                    </h3>
                    {save.active && (
                      <span className="text-xs font-bold uppercase tracking-wider text-primary">
                        Ativo
                      </span>
                    )}
                  </div>
                  <p className="tabular text-sm font-semibold text-foreground">
                    {save.progress.coins} TurnoCoins · Fase {save.progress.unlocked} liberada
                  </p>
                  <p className="tabular text-xs font-semibold text-primary">
                    Fase 1 {formatStars(save.progress.bestStars[0] ?? 0)} · Fase 2{" "}
                    {formatStars(save.progress.bestStars[1] ?? 0)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Último uso: {formatLastUsed(save.ultimoUsoEm)}
                  </p>
                </div>

                {isRenaming && (
                  <form
                    onSubmit={(e) => handleRenameSubmit(e, save.id)}
                    className="space-y-2 border-t border-border/60 pt-2"
                  >
                    <input
                      aria-label={`Novo nome para ${save.nome}`}
                      className="w-full rounded-md border border-input bg-background/80 px-2.5 py-1.5 text-sm text-foreground"
                      maxLength={24}
                      value={renameText}
                      onChange={(e) => setRenameText(e.target.value)}
                      autoFocus
                    />
                    <div className="flex gap-2">
                      <Button type="submit" size="sm">
                        Salvar nome
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setRenamingId(null)}
                      >
                        Cancelar
                      </Button>
                    </div>
                  </form>
                )}

                {isExported && (
                  <div className="space-y-2 border-t border-border/60 pt-2">
                    <textarea
                      aria-label={`Código exportado de ${save.nome}`}
                      readOnly
                      rows={3}
                      value={exportedCode}
                      className="w-full rounded-md border border-input bg-background/80 px-2.5 py-1.5 font-mono text-[11px] text-foreground"
                      onFocus={(e) => e.currentTarget.select()}
                    />
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void handleCopy(save.id, exportedCode)}
                      >
                        {copiedId === save.id ? (
                          <>
                            <Check className="h-3.5 w-3.5" /> Copiado
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" /> Copiar
                          </>
                        )}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setExportedId(null)}
                      >
                        Fechar
                      </Button>
                    </div>
                  </div>
                )}

                {isDeleting && (
                  <form
                    onSubmit={(e) => handleDeleteSubmit(e, save.id)}
                    className="space-y-2 border-t border-destructive/40 pt-2"
                  >
                    <p className="text-xs text-muted-foreground">
                      Digite <b className="text-foreground">{save.nome}</b> para confirmar a
                      exclusão definitiva:
                    </p>
                    <input
                      aria-label={`Confirmar exclusão de ${save.nome}`}
                      className="w-full rounded-md border border-input bg-background/80 px-2.5 py-1.5 text-sm text-foreground"
                      value={deleteConfirmText}
                      onChange={(e) => setDeleteConfirmText(e.target.value)}
                      autoFocus
                    />
                    <div className="flex gap-2">
                      <Button type="submit" size="sm" variant="destructive">
                        Confirmar exclusão
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setDeletingId(null);
                          setDeleteConfirmText("");
                        }}
                      >
                        Cancelar
                      </Button>
                    </div>
                  </form>
                )}

                {isResetting && (
                  <div className="space-y-2 border-t border-destructive/40 pt-2">
                    <p className="text-xs text-muted-foreground">
                      Este é o último save restante. Deseja zerar TurnoCoins, melhorias, treinos e
                      estrelas de <b className="text-foreground">{save.nome}</b>?
                    </p>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        onClick={() => handleResetConfirm(save.id)}
                      >
                        Confirmar zerar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setResettingId(null)}
                      >
                        Cancelar
                      </Button>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5 border-t border-border/60 pt-3">
                  <Button type="button" size="sm" onClick={() => handlePlay(save.id)}>
                    <Play className="h-3.5 w-3.5 fill-current" /> Jogar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      resetSubForms();
                      setRenamingId(save.id);
                      setRenameText(save.nome);
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" /> Renomear
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleExport(save.id)}
                  >
                    <Download className="h-3.5 w-3.5" /> Exportar
                  </Button>
                  {canDelete ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        resetSubForms();
                        setDeletingId(save.id);
                        setDeleteConfirmText("");
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Excluir
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        resetSubForms();
                        setResettingId(save.id);
                      }}
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Zerar este save
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}

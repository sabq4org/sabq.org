import { draftDiffersFromArticle } from "@/lib/articleDraft";
import { featuredFieldForSave } from "@/lib/articleFeaturedField";
import {
  canServerAutosaveExistingDraft,
  draftCompareIgnoredKeys,
  draftIsStillRestorable,
  readMigratedLocalDraft,
  stableLocalDraftKey,
} from "@/lib/articleAutosave";
import { useArticleServerAutosave } from "@/hooks/useArticleServerAutosave";
import { OpinionExtrasEditorPanel } from "@/components/opinion/OpinionExtrasEditorPanel";
/* eslint-disable no-console, no-restricted-syntax -- legacy debt, predates the
   guardrails: 93 console.log (stripped from prod by vite esbuild.pure) and 14
   raw fetch('/api') callsites. Both get fixed properly as pieces are extracted
   during the article-editor-split refactor; remove this disable at the end. */
import { useState, useEffect, useCallback, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link, useParams, useLocation, useSearch } from "wouter";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  rectSortingStrategy,
} from "@dnd-kit/sortable";
import DatePicker, { registerLocale } from "react-datepicker";
import { ar } from "date-fns/locale";
import "react-datepicker/dist/react-datepicker.css";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

registerLocale("ar", ar);
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import {
  Save,
  Send,
  ArrowRight,
  Sparkles,
  NotebookPen,
  FileText,
  ImagePlus,
  Loader2,
  Upload,
  Zap,
  AlertCircle,
  Calendar,
  Hash,
  Eye,
  EyeOff,
  Image as ImageIcon,
  LayoutGrid,
  Share2,
  Layers,
  X,
  BarChart3,
  CheckCircle2,
  Check,
  Wand2,
  Clock,
  RotateCcw,
  Trash2,
  ChevronDown,
  Focus,
  Link2,
  ImageDown,
  Download,
  ExternalLink,
  Maximize2,
  Play,
  Paperclip,
  Star,
  Lock,
  RefreshCw,
  Mail,
  User,
  SpellCheck,
  Frame,
  MoreHorizontal,
  BookOpen,
} from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { BannedWordNotice, type BannedWordBlock } from "@/components/editor/BannedWordNotice";
import {
  ChiefReferralBanner,
  ChiefReferralButton,
  ChiefReferralDialog,
  type ChiefReferralRequest,
} from "@/components/editor/ChiefReferral";
import { BANNED_WORD_HOLD_PERMISSION, REFERRED_TO_CHIEF_CODE, bannedWordHoldMessage, type BannedWordMatch, type PublishHoldSummary } from "@shared/publishBannedWords";
import { DashboardLayout } from "@/components/DashboardLayout";
import { SeoPreview } from "@/components/SeoPreview";
import { useToast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { useAuth, hasAnyPermission, hasPermission } from "@/hooks/useAuth";
import { isContributorRoleOnly, isOpinionAndNewsContributor, isOpinionOnlyContributor } from "@shared/effectiveRoles";
import { useArticleAiTools } from "@/hooks/useArticleAiTools";
import { TitleProofreadDialog } from "@/components/article-editor/TitleProofreadDialog";
import { ProofreadDialog } from "@/components/article-editor/ProofreadDialog";
import { EditAndGenerateStreamDialog } from "@/components/article-editor/EditAndGenerateStreamDialog";
import { SabqEditorAssistant } from "@/components/article-editor/SabqEditorAssistant";
import { PublishFirstPanel } from "@/components/article-editor/PublishFirstPanel";
import { editorialCategoryChoices, type PublishFirstRiskLabel } from "@shared/publishFirst";
import { useArticleEditLock } from "@/hooks/useArticleEditLock";
import { DraftLockedEditorBanner, type DraftLockArticle } from "@/components/articles/DraftLockControls";
import { draftLockBlocksUser, type DraftLockFields } from "@shared/draftLock";
import { useEditorPresence } from "@/hooks/useEditorPresence";
import { PERMISSION_CODES, SUPERUSER_ROLE_NAMES } from "@shared/rbac-constants";
import { apiRequest, apiUrl, queryClient, getCsrfToken } from "@/lib/queryClient";
import { BOT_DRAFT_READY_STATUS } from "@shared/botDrafts";
import {
  markArticleSubmittedInAnalyticsCache,
  invalidateContributorAnalytics,
} from "@/lib/contributorAnalyticsCache";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Category, ArticleWithDetails } from "@shared/schema";
import { RichTextEditor } from "@/components/RichTextEditor";
import { TagInput } from "@/components/TagInput";
import { ReporterSelect } from "@/components/ReporterSelect";
import { OpinionAuthorSelect } from "@/components/OpinionAuthorSelect";
import { MEDIA_LICENSE_DASHBOARD_WARNING, MEDIA_LICENSE_REQUIRED_MESSAGE } from "@shared/mediaLicense";
import { useMediaLicenseGate } from "@/hooks/useMediaLicenseGate";
import {
  WriterEditorialNoticesMobile,
} from "@/components/WriterEditorialNotices";
import {
  WriterEditorCanvas,
  WriterEditorNoteCard,
  WriterEditorTopBar,
  WriterMobileReadinessBar,
  WriterSubmitRail,
  highlightPassageInEditor,
} from "@/components/writer/editor/WriterEditorChrome";
import { buildWriterReadiness, findQuotedPassage, formatWriterSlot } from "@/lib/writerSubmitReadiness";
import { ImageFocalPointPicker } from "@/components/ImageFocalPointPicker";
import { SmartLinksPanel } from "@/components/SmartLinksPanel";
import { MediaLibraryPicker } from "@/components/dashboard/MediaLibraryPicker";
import { HeroImageSuggestions } from "@/components/dashboard/HeroImageSuggestions";
import { HeroRightsDialog } from "@/components/dashboard/HeroRightsDialog";
import { InlineHeadlineSuggestions } from "@/components/InlineHeadlineSuggestions";
import { PollEditor, type PollData } from "@/components/PollEditor";
import { WhatsAppCtaEditor, type WhatsAppCtaData } from "@/components/WhatsAppCtaEditor";
import { normalizeWhatsAppPhone } from "@shared/whatsappCta";
import { WeeklyPhotosEditor } from "@/components/WeeklyPhotosEditor";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { WriterDayPicker } from "@/pages/opinion-author/WriterPriorityRail";
import { WriterUnsentDraftDialog, type WriterUnsentDraftState } from "@/components/writer/editor/WriterUnsentDraftDialog";
import { AIImageGeneratorDialog } from "@/components/AIImageGeneratorDialog";
import { OpenAIImageGeneratorDialog } from "@/components/OpenAIImageGeneratorDialog";
import { InfographicGeneratorDialog } from "@/components/InfographicGeneratorDialog";
import { InfographicAiDialog } from "@/components/InfographicAiDialog";
import { InfographicDataEditor } from "@/components/dashboard/InfographicDataEditor";
import { InfographicBannerCropDialog } from "@/components/dashboard/InfographicBannerCropDialog";
import { InfographicFrontImageCard } from "@/components/dashboard/InfographicFrontImageCard";
import { InfographicStudioCard } from "@/components/dashboard/InfographicStudioCard";
import { StoryCardsGenerator } from "@/components/StoryCardsGenerator";
import { AutoImageGenerator } from "@/components/AutoImageGenerator";
import { ThumbnailGenerator } from "@/components/ThumbnailGenerator";
import { ImageUploadDialog } from "@/components/ImageUploadDialog";
import { LogoComposerDialog } from "@/components/LogoComposerDialog";
import { Progress } from "@/components/ui/progress";
import { ArticleTimeline } from "@/components/dashboard/ArticleTimeline";
import type { Editor } from "@tiptap/react";
import type { MediaFile } from "@shared/schema";
import { SortableAttachmentItem } from "@/components/article-editor/SortableAttachmentItem";
import { ImageCaptionForm } from "@/components/article-editor/ImageCaptionForm";
import {
  listEditableAttachments,
  mediaAssetUrl,
} from "@/components/article-editor/mediaAssetHelpers";
import { generateSlug } from "@/lib/slug";
import { cn } from "@/lib/utils";
import { ArticleEditRequestsBanner } from "@/components/articles/ArticleEditRequests";
import { EditorTitleCheckNotice } from "@/components/articles/TitleCheckBadge";
import { isAvifFile, transcodeAvifInBrowser } from "@/lib/browserImageTranscode";
import { uploadNewsImage, newsImageUploadLabel, NEWS_IMAGE_MAX_BYTES, type NewsImageUploadProgress } from "@/lib/newsImageUpload";
import { displayTimeZone } from "@/lib/displayTimeZone";
import { PublisherOnBehalfField } from "@/components/PublisherOnBehalfField";
import { useEditorUiFlags } from "@/hooks/useEditorUiFlags";
import { HibrBot, HIBR_CSS, useHibrHidden, type HibrScene } from "@/components/editor/HibrBot";
import { EDITOR_BOT } from "@shared/editorUiFlags";
import { EditorFoldPanel } from "@/components/editor/EditorFoldPanel";
import { AiGateHintLine, EditorSavePill } from "@/components/editor/EditorSaveState";
import {
  GENERATE_MIN_CHARS,
  PROOFREAD_MIN_CHARS,
  editorSaveView,
  fieldsSignature,
  formatSaveTime,
  isGuardedInternalHref,
  visibleTextLength,
} from "@/lib/editorSaveState";
import { ON_BEHALF_PUBLISHER_FIELD, type PublisherChoicesResponse } from "@shared/publisherOnBehalf";

// تعطيل مؤقت لحاجز توثيق حقوق الصورة عند النشر.
// غيّر القيمة إلى true لإعادة الخطوة دون استرجاع الكود المحذوف.
const HERO_RIGHTS_GATE_ENABLED = false;

// المحرر الجديد: شكل النموذج المعتمد (12-06) فوق المكونات القائمة نفسها.
// كل القواعد محصورة في .editor-v2، فالمحرر السابق لا يتأثر؛ وفي الوضع الداكن يبقى شكل الثيم كما هو.
const EDITOR_V2_CSS = `
  html:not(.dark) .article-editor-stage.editor-v2 {
    --ev-bg: #F4F7FB; --ev-ink: #0F172A; --ev-mut: #475569; --ev-line: #E8EEF5;
    --ev-bd: #CBD8E6; --ev-blue: #1E9BE6; --ev-link: #0B6FA8; --ev-soft: #E6F4FD;
    --ev-amb: #9A5B08; --ev-ambs: #FFF3DF; --ev-grn: #166534; --ev-grns: #E5F5EC;
    background: var(--ev-bg);
    border-radius: 22px;
    padding: 12px;
    color: var(--ev-ink);
  }
  @media (min-width: 1024px) {
    html:not(.dark) .article-editor-stage.editor-v2 { padding: 16px 20px; }
  }
  /* الشريط العلوي */
  html:not(.dark) .article-editor-stage.editor-v2 [data-editor-topbar] {
    border: 1px solid var(--ev-line) !important;
    border-radius: 18px !important;
    background: #fff !important;
    box-shadow: 0 1px 2px rgba(15,23,42,.04) !important;
    padding: 9px 14px !important;
  }
  html:not(.dark) .article-editor-stage.editor-v2 [data-editor-topbar] h1 { font-size: 17px; font-weight: 800; }
  /* البطاقات: بيضاء هادئة بحد خفيف وزوايا 18 */
  html:not(.dark) .article-editor-stage.editor-v2 .shadcn-card,
  html:not(.dark) .article-editor-stage.editor-v2 [data-testid="publish-readiness"],
  html:not(.dark) .article-editor-stage.editor-v2 [data-testid="fold-ai-image-studio"] {
    border: 1px solid var(--ev-line) !important;
    border-radius: 18px !important;
    background: #fff !important;
    box-shadow: 0 1px 2px rgba(15,23,42,.04) !important;
    transition: box-shadow .2s ease, border-color .2s ease;
  }
  html:not(.dark) .article-editor-stage.editor-v2 .shadcn-card .shadcn-card {
    box-shadow: inset 0 0 0 1px var(--ev-line) !important;
  }
  html:not(.dark) .article-editor-stage.editor-v2 .shadcn-card:focus-within {
    border-color: #9ED3F6 !important;
    box-shadow: 0 0 0 1.5px #9ED3F6, 0 4px 14px rgba(30,155,230,.08) !important;
  }
  html:not(.dark) .article-editor-stage.editor-v2 .shadcn-card > div:first-child { padding: 14px 20px 6px; }
  html:not(.dark) .article-editor-stage.editor-v2 .shadcn-card > div:last-child {
    padding-left: 20px; padding-right: 20px; padding-bottom: 16px;
  }
  html:not(.dark) .article-editor-stage.editor-v2 .shadcn-card > div:first-child .text-2xl {
    font-size: 15px; font-weight: 700; color: var(--ev-ink); letter-spacing: 0;
  }
  html:not(.dark) .article-editor-stage.editor-v2 .shadcn-card > div:first-child .text-2xl > svg,
  html:not(.dark) .article-editor-stage.editor-v2 [data-testid="ai-image-studio-block"] .text-2xl > span:first-child:has(> svg) {
    display: none;
  }
  html:not(.dark) .article-editor-stage.editor-v2 .shadcn-card [class*="border-t"],
  html:not(.dark) .article-editor-stage.editor-v2 .shadcn-card [class*="border-b"] { border-color: var(--ev-line); }
  html:not(.dark) .article-editor-stage.editor-v2 .text-muted-foreground { color: var(--ev-mut); }
  /* الحقول */
  html:not(.dark) .article-editor-stage.editor-v2 .shadcn-card input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]):not(.border-0),
  html:not(.dark) .article-editor-stage.editor-v2 .shadcn-card textarea,
  html:not(.dark) .article-editor-stage.editor-v2 .shadcn-card select,
  html:not(.dark) .article-editor-stage.editor-v2 .shadcn-card button[role="combobox"] {
    border: 1px solid var(--ev-bd) !important;
    border-radius: 12px !important;
    background: #fff !important;
    box-shadow: none !important;
    font-size: 14px;
    color: var(--ev-ink);
  }
  html:not(.dark) .article-editor-stage.editor-v2 .shadcn-card div.border:has(> input.border-0) {
    border: 1px solid var(--ev-bd) !important; border-radius: 12px !important; background: #fff !important;
  }
  html:not(.dark) .article-editor-stage.editor-v2 .shadcn-card input::placeholder,
  html:not(.dark) .article-editor-stage.editor-v2 .shadcn-card textarea::placeholder { font-style: normal; color: #64748B; }
  html:not(.dark) .article-editor-stage.editor-v2 .shadcn-card input:focus-visible,
  html:not(.dark) .article-editor-stage.editor-v2 .shadcn-card textarea:focus-visible,
  html:not(.dark) .article-editor-stage.editor-v2 .shadcn-card button[role="combobox"]:focus-visible {
    border-color: var(--ev-blue) !important;
    box-shadow: 0 0 0 3px rgba(30,155,230,.14) !important;
    outline: none;
  }
  html:not(.dark) .article-editor-stage.editor-v2 .shadcn-card label { color: var(--ev-mut); font-weight: 600; }
  /* العنوان والفرعي: بلا إطار، العنوان كبير وعريض بتباين واضح */
  html:not(.dark) .article-editor-stage.editor-v2 .shadcn-card [data-testid="input-title"]:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]):not(.border-0) {
    border: 1px solid #DCE5EE !important;
    background: #F7FAFD !important;
    border-radius: 14px !important;
    box-shadow: none !important;
    min-height: 56px;
    padding: 10px 16px !important;
    transition: border-color .15s, box-shadow .15s, background-color .15s;
    font-size: clamp(22px, 2.3vw, 28px) !important;
    font-weight: 800 !important;
    letter-spacing: -0.015em;
    line-height: 1.45;
    /* العنوان الطويل يلتف على سطر ثانٍ بدل أن يختفي آخره تحت الأزرار. */
    resize: none !important;
    overflow: hidden;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  html:not(.dark) .article-editor-stage.editor-v2 .shadcn-card [data-testid="input-title"]::placeholder {
    font-size: clamp(19px, 2vw, 24px); font-weight: 700; color: #64748B;
  }
  html:not(.dark) .article-editor-stage.editor-v2 .shadcn-card input[data-testid="input-subtitle"]:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]):not(.border-0) {
    border: 1px solid #DCE5EE !important;
    background: #F7FAFD !important;
    border-radius: 12px !important;
    box-shadow: none !important;
    height: auto !important;
    min-height: 44px;
    padding: 8px 14px !important;
    transition: border-color .15s, box-shadow .15s, background-color .15s;
    font-size: 15px !important;
  }
  /* عند الكتابة: الإطار أزرق سبق والخلفية بيضاء. */
  html:not(.dark) .article-editor-stage.editor-v2 .shadcn-card [data-testid="input-title"]:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]):not(.border-0):focus,
  html:not(.dark) .article-editor-stage.editor-v2 .shadcn-card input[data-testid="input-subtitle"]:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]):not(.border-0):focus {
    border-color: #1E9BE6 !important;
    background: #fff !important;
    box-shadow: 0 0 0 3px rgba(30,155,230,.14) !important;
    outline: none;
  }
  html:not(.dark) .article-editor-stage.editor-v2 [data-testid="title-char-count"] {
    background: none !important; color: var(--ev-mut) !important; font-weight: 600;
  }
  /* الأزرار: حبوب بإطار رفيع وتباين واضح */
  html:not(.dark) .article-editor-stage.editor-v2 button[class*="button-outline"],
  html:not(.dark) .article-editor-stage.editor-v2 a[class*="button-outline"] {
    border-radius: 999px !important;
    border-color: var(--ev-bd) !important;
    background: #fff !important;
    color: var(--ev-link) !important;
    box-shadow: none !important;
    min-height: 34px;
    font-weight: 600;
  }
  html:not(.dark) .article-editor-stage.editor-v2 button[class*="button-outline"]:disabled {
    opacity: .64 !important;
    color: var(--ev-mut) !important;
  }
  html:not(.dark) .article-editor-stage.editor-v2 button[class*="button-outline"]:hover:not(:disabled) {
    background: #F5FBFF !important; border-color: #9ED3F6 !important;
  }
  html:not(.dark) .article-editor-stage.editor-v2 button[class*="button-outline"] svg { color: currentColor !important; }
  html:not(.dark) .article-editor-stage.editor-v2 button[class*="border-primary-border"],
  html:not(.dark) .article-editor-stage.editor-v2 a[class*="border-primary-border"] {
    border-radius: 999px !important;
    background: var(--ev-blue) !important;
    border-color: var(--ev-blue) !important;
    color: #fff !important;
    min-height: 36px;
    padding-inline: 18px;
  }
  html:not(.dark) .article-editor-stage.editor-v2 [data-editor-topbar] button { min-height: 36px !important; padding-inline: 14px; }
  html:not(.dark) .article-editor-stage.editor-v2 [data-editor-topbar] a { display: inline-flex; align-items: center; white-space: nowrap; }
  html:not(.dark) .article-editor-stage.editor-v2 [data-editor-topbar] button[data-testid="button-editor-more"] { padding-inline: 0 !important; width: 36px; }
  /* شريط أدوات المحتوى: «تحرير وتوليد شامل» كبير متدرّج، والباقي رقائق */
  html:not(.dark) .article-editor-stage.editor-v2 .ev2-ribbon {
    border: 0 !important; background: none !important; padding: 4px 0 0 !important;
  }
  html:not(.dark) .article-editor-stage.editor-v2 .ev2-ribbon > div { align-items: flex-start; }
  html:not(.dark) .article-editor-stage.editor-v2 .ev2-ribbon button {
    min-height: 38px !important; height: auto !important; padding: 6px 14px !important;
    font-size: 13.5px !important; border-radius: 999px !important;
    background: #F5FBFF !important; border: 1px solid #CFE6F7 !important; color: var(--ev-link) !important;
    font-weight: 600 !important;
  }
  html:not(.dark) .article-editor-stage.editor-v2 .ev2-ribbon button svg { color: currentColor !important; width: 16px; height: 16px; }
  html:not(.dark) .article-editor-stage.editor-v2 .ev2-ribbon button[data-testid="button-edit-and-generate"] {
    background: linear-gradient(90deg, #1E9BE6, #4CBCFD) !important;
    border: 0 !important;
    color: #fff !important;
    font-weight: 600 !important;
    padding: 8px 20px !important;
    min-height: 40px !important;
    box-shadow: 0 6px 16px rgba(30,155,230,.25) !important;
  }
  html:not(.dark) .article-editor-stage.editor-v2 .ev2-ribbon button:disabled { opacity: .62; }
  /* محرر النص */
  html:not(.dark) .article-editor-stage.editor-v2 .rich-text-editor { border-color: var(--ev-line) !important; border-radius: 16px; }
  html:not(.dark) .article-editor-stage.editor-v2 .rich-text-editor__toolbar { background: #fff !important; border-color: var(--ev-line) !important; }
  html:not(.dark) .article-editor-stage.editor-v2 .rich-text-editor__chrome { box-shadow: 0 1px 0 var(--ev-line); background: #fff; }
  html:not(.dark) .article-editor-stage.editor-v2 .shadcn-card .ProseMirror,
  html:not(.dark) .article-editor-stage.editor-v2 .shadcn-card [data-editor-shell],
  html:not(.dark) .article-editor-stage.editor-v2 .shadcn-card .tiptap { background: #fff !important; }
  html:not(.dark) .article-editor-stage.editor-v2 .rich-text-editor__content { font-size: 17px; line-height: 1.95; }
  html:not(.dark) .article-editor-stage.editor-v2 .rich-text-editor__toolbar button {
    border-radius: 10px !important; padding-inline: 6px !important; min-height: 32px !important; box-shadow: none !important;
  }
  html:not(.dark) .article-editor-stage.editor-v2 .rich-text-editor__toolbar button:not([class*="border-primary-border"]),
  html:not(.dark) .article-editor-stage.editor-v2 .rich-text-editor__toolbar button[class*="button-outline"] {
    border-color: transparent !important; background: none !important; color: var(--ev-ink) !important;
  }
  html:not(.dark) .article-editor-stage.editor-v2 .rich-text-editor__toolbar button:not([class*="border-primary-border"]):hover:not(:disabled) {
    background: #F1F5F9 !important;
  }
  /* الصورة البارزة: منطقة إسقاط منقطة مدمجة ونظيفة */
  html:not(.dark) .article-editor-stage.editor-v2 #editor-section-hero-image .border-dashed {
    border: 1.5px dashed #C7DBEC !important;
    border-radius: 14px !important;
    background: #FAFCFE !important;
    padding: 12px 14px !important;
  }
  html:not(.dark) .article-editor-stage.editor-v2 [data-testid="featured-image-guidance"],
  html:not(.dark) .article-editor-stage.editor-v2 [data-testid="infographic-mode-note"] {
    border: 0 !important; border-radius: 14px !important; background: var(--ev-soft) !important; color: var(--ev-link);
  }
  /* توليد الصور: صندوق متدرّج ناعم، والأنماط رقائق */
  html:not(.dark) .article-editor-stage.editor-v2 [data-testid="ai-image-studio-block"] {
    background: linear-gradient(120deg, #EEF7FF, #F3F1FF) !important;
    box-shadow: none !important;
    border-radius: 16px !important;
  }
  html:not(.dark) .article-editor-stage.editor-v2 [data-testid="ai-image-studio-block"] button[class*="button-outline"] {
    font-weight: 600 !important; font-size: 13px !important; min-height: 36px;
  }
  html:not(.dark) .article-editor-stage.editor-v2 [data-testid="ai-image-studio-block"] [class*="bg-muted/50"] {
    background: rgba(255,255,255,.75) !important; border: 0 !important; border-radius: 14px !important;
  }
  html:not(.dark) .article-editor-stage.editor-v2 [data-testid="ai-image-studio-block"] .grid:has(> [data-testid^="image-style-"]) {
    display: flex !important; flex-wrap: wrap; gap: 8px;
  }
  html:not(.dark) .article-editor-stage.editor-v2 [data-testid^="image-style-"] {
    flex-direction: row !important; align-items: center !important; width: auto;
    border: 1px solid var(--ev-bd) !important; border-radius: 999px !important;
    background: #fff !important; color: var(--ev-link) !important;
    padding: 6px 16px !important; min-height: 38px; box-shadow: none !important;
  }
  html:not(.dark) .article-editor-stage.editor-v2 [data-testid^="image-style-"] * { color: inherit !important; }
  html:not(.dark) .article-editor-stage.editor-v2 [data-testid^="image-style-"] > span,
  html:not(.dark) .article-editor-stage.editor-v2 [data-testid^="image-style-"] > div > span,
  html:not(.dark) .article-editor-stage.editor-v2 [data-testid^="image-style-"] > div > div > span:first-child { display: none !important; }
  html:not(.dark) .article-editor-stage.editor-v2 [data-testid^="image-style-"] > div { width: auto !important; }
  html:not(.dark) .article-editor-stage.editor-v2 [data-testid^="image-style-"][aria-pressed="true"] {
    background: var(--ev-blue) !important; border-color: var(--ev-blue) !important; color: #fff !important;
  }
  /* جاهزية النشر: شبكة رقائق مضغوطة من عمودين لإبراز بيانات المادة فوق الطيّة */
  html:not(.dark) .article-editor-stage.editor-v2 .ev2-chk {
    list-style: none; margin: 10px 0 0; padding: 0;
    display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px;
  }
  html:not(.dark) .article-editor-stage.editor-v2 .ev2-chk button {
    display: flex; width: 100%; align-items: center; gap: 6px; padding: 6px 8px; font-size: 12.5px; font-weight: 600;
    background: #F8FAFC; border: 1px solid var(--ev-line); border-radius: 10px; cursor: pointer; text-align: start; color: var(--ev-ink);
    transition: background .15s, border-color .15s;
  }
  html:not(.dark) .article-editor-stage.editor-v2 .ev2-chk button:hover {
    background: #F1F5F9; border-color: var(--ev-bd);
  }
  html:not(.dark) .article-editor-stage.editor-v2 .ev2-chk i {
    width: 18px; height: 18px; border-radius: 50%; flex: none; display: grid; place-items: center;
    font-style: normal; font-size: 11px; font-weight: 700; background: var(--ev-ambs); color: var(--ev-amb);
    transition: .3s;
  }
  html:not(.dark) .article-editor-stage.editor-v2 .ev2-chk .w { color: var(--ev-amb); }
  html:not(.dark) .article-editor-stage.editor-v2 .ev2-chk .y { background: #F0FDF4; border-color: #DCFCE7; color: var(--ev-grn); }
  html:not(.dark) .article-editor-stage.editor-v2 .ev2-chk .y i { background: var(--ev-grns); color: var(--ev-grn); }
  html:not(.dark) .article-editor-stage.editor-v2 .ev2-bar { height: 5px; border-radius: 99px; background: var(--ev-line); overflow: hidden; margin-top: 8px; }
  html:not(.dark) .article-editor-stage.editor-v2 .ev2-bar i {
    display: block; height: 100%; border-radius: 99px; transition: width .6s;
    background: linear-gradient(90deg, #4CBCFD, #1E9BE6);
  }
  html:not(.dark) .article-editor-stage.editor-v2 .ev2-pill {
    display: inline-flex; align-items: center; gap: 6px; border: 0; border-radius: 999px;
    background: var(--ev-soft); color: var(--ev-link); font-size: 12.5px; font-weight: 700;
    padding: 3px 12px 3px 6px; min-height: 36px; cursor: pointer; white-space: nowrap;
  }
  html:not(.dark) .article-editor-stage.editor-v2 .ev2-pill img { width: 26px; height: 26px; object-fit: contain; }
  html:not(.dark) .article-editor-stage.editor-v2 .ev2-pill.ok { background: var(--ev-grns); color: var(--ev-grn); }
  /* ===== الجوال والآيباد (تخطيط فقط، في الوضعين الفاتح والداكن) ===== */
  /* مفاتيح التشغيل والاختيار: قاعدة اللمس العامة (44px) كانت تضخّمها إلى دوائر كبيرة. */
  @media (max-width: 768px) {
    .article-editor-stage.editor-v2 button[role="switch"],
    .article-editor-stage.editor-v2 button[role="radio"],
    .article-editor-stage.editor-v2 button[role="checkbox"] {
      min-width: 0 !important;
      min-height: 0 !important;
    }
  }
  @media (max-width: 1023px) {
    /* الحفظ والنشر والجاهزية موجودة في الشريط السفلي الثابت؛ لا نكررها أعلى الصفحة. */
    .article-editor-stage.editor-v2 [data-editor-topbar] [data-testid="button-save-draft"],
    .article-editor-stage.editor-v2 [data-editor-topbar] [data-testid="button-publish"],
    .article-editor-stage.editor-v2 [data-editor-topbar] [data-testid="ev2-readiness-pill"] {
      display: none !important;
    }
    .article-editor-stage.editor-v2 [data-editor-topbar] {
      flex-direction: row !important;
      flex-wrap: wrap;
      align-items: center !important;
    }
    .article-editor-stage.editor-v2 [data-editor-topbar] > div:first-child { flex: 1 1 0; min-width: 0; }
    .article-editor-stage.editor-v2 [data-editor-topbar] > div:has([data-testid="button-editor-more"]) {
      width: auto !important;
      flex-direction: row !important;
      align-items: center !important;
    }
    .article-editor-stage.editor-v2 [data-editor-topbar] div:has(> [data-testid="button-editor-more"]) {
      display: flex !important;
      width: auto !important;
      gap: 8px;
    }
    /* لا يختفي آخر المحتوى خلف الشريط السفلي. */
    .article-editor-stage.editor-v2 { padding-bottom: 96px !important; }
  }
  @media (max-width: 640px) {
    .article-editor-stage.editor-v2 { padding: 8px 6px 96px !important; border-radius: 0; }
    .article-editor-stage.editor-v2 .shadcn-card > div:first-child { padding: 14px 14px 6px !important; }
    .article-editor-stage.editor-v2 .shadcn-card > div:last-child {
      padding-left: 14px !important; padding-right: 14px !important; padding-bottom: 14px !important;
    }
    /* العنوان يأخذ السطر كاملًا، وزرّا التدقيق والاقتراح ينزلان تحته صغيرين بأسمائهما. */
    .article-editor-stage.editor-v2 div:has(> [data-testid="input-title"]) { flex-wrap: wrap; row-gap: 6px; }
    .article-editor-stage.editor-v2 .shadcn-card [data-testid="input-title"]:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]):not(.border-0) {
      flex: 1 0 100% !important;
      min-height: 44px;
      font-size: 20px !important;
    }
    .article-editor-stage.editor-v2 [data-testid="button-proofread-title"],
    .article-editor-stage.editor-v2 [data-testid="button-ai-title"] {
      height: 34px !important; min-height: 34px !important; padding: 0 12px !important;
    }
    .article-editor-stage.editor-v2 [data-testid="button-proofread-title"] span,
    .article-editor-stage.editor-v2 [data-testid="button-ai-title"] span { display: inline !important; }
  }
`;

/** عنوان المحرر الجديد: يلتف على أكثر من سطر ويطول مع النص، ويبقى سطرًا منطقيًا واحدًا (Enter لا يضيف سطرًا). */
function AutoGrowTitle({
  value,
  onChange,
  placeholder,
  disabled,
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder: string;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fit = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, []);
  useEffect(() => {
    fit();
  }, [value, fit]);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => fit());
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit]);
  return (
    <Textarea
      ref={ref}
      rows={1}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/[\r\n]+/g, " "))}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.preventDefault();
      }}
      placeholder={placeholder}
      disabled={disabled}
      className="min-h-11 min-w-0 flex-1 resize-none overflow-hidden text-base font-bold sm:text-lg"
      data-testid="input-title"
    />
  );
}

export default function ArticleEditor() {
  const params = useParams<{ id: string }>();
  const [location, navigate] = useLocation();
  // wouter v3 يستبعد ?query من location — نقرأها من useSearch (مثل ?type=opinion في القائمة)
  const search = useSearch();
  
  // Extract pathname without query string
  const pathname = location.split('?')[0].replace(/\/+$/, '');
  const isNewArticle = pathname.endsWith('/article/new') || pathname.endsWith('/articles/new') || pathname === '/dashboard/articles' || !params.id || params.id === 'new' || params.id === 'articles';
  
  // Extract id strictly from params or edit path, preventing fallback to "articles"
  const rawId = params.id || (pathname.endsWith('/edit') ? pathname.split('/').slice(-2)[0] : pathname.split('/').pop());
  const id = (!isNewArticle && rawId && rawId !== 'new' && rawId !== 'articles') ? rawId : undefined;
  
  // Extract query parameters from URL
  const queryParams = new URLSearchParams(search || location.split('?')[1] || '');
  const typeParam = queryParams.get('type') as "news" | "opinion" | "analysis" | "column" | "infographic" | "weekly_photos" | null;
  
  console.log('[ArticleEditor] params:', params);
  console.log('[ArticleEditor] location:', location);
  console.log('[ArticleEditor] pathname:', pathname);
  console.log('[ArticleEditor] extracted id:', id);
  console.log('[ArticleEditor] isNewArticle:', isNewArticle);
  console.log('[ArticleEditor] type query param:', typeParam);

  // Article fields
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [newsletterSubtitle, setNewsletterSubtitle] = useState("");
  const [newsletterExcerpt, setNewsletterExcerpt] = useState("");
  const [isGeneratingNewsletterContent, setIsGeneratingNewsletterContent] = useState(false);
  const [slug, setSlug] = useState("");
  const [content, setContent] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [riskLabel, setRiskLabel] = useState<"" | PublishFirstRiskLabel>("");
  const [updateReason, setUpdateReason] = useState("");
  // 📰 Default reporter: صحيفة سبق (newspaper account) for new articles
  const NEWSPAPER_ACCOUNT_ID = 'RnP7eDOAl5T5rGpib9_8d';
  const [reporterId, setReporterId] = useState<string | null>(isNewArticle ? NEWSPAPER_ACCOUNT_ID : null);
  const [opinionAuthorId, setOpinionAuthorId] = useState<string | null>(null);
  // «الناشر»: undefined = لم يُحدد بعد (لا يُرسل)، null = خبر سبق، وإلا معرّف الوكالة.
  const [onBehalfPublisherId, setOnBehalfPublisherId] = useState<string | null | undefined>(undefined);
  const [articleType, setArticleType] = useState<"news" | "opinion" | "analysis" | "column" | "infographic" | "weekly_photos">(
    typeParam || "news"
  );
  
  // Weekly Photos data state
  const [weeklyPhotosData, setWeeklyPhotosData] = useState<{
    photos: Array<{ imageUrl: string; caption: string; credit?: string }>;
  }>({
    photos: Array(7).fill({ imageUrl: "", caption: "", credit: "" }),
  });
  const [previousArticleType, setPreviousArticleType] = useState<"news" | "opinion" | "analysis" | "column">("news");
  const [isInfographic, setIsInfographic] = useState(false);
  
  // Data Infographic fields
  const [infographicType, setInfographicType] = useState<"image" | "data">("image");
  const [infographicData, setInfographicData] = useState<any>(null);
  
  // Infographic Banner fields (horizontal 16:9 banner for card displays)
  const [infographicBannerUrl, setInfographicBannerUrl] = useState("");
  const [isAiGeneratedInfographicBanner, setIsAiGeneratedInfographicBanner] = useState(false);
  const [isUploadingInfographicBanner, setIsUploadingInfographicBanner] = useState(false);
  const [bannerUploadProgress, setBannerUploadProgress] = useState<NewsImageUploadProgress>({ phase: "preparing", percent: 0 });
  const [isGeneratingInfographicBanner, setIsGeneratingInfographicBanner] = useState(false);
  const [showInfographicCropDialog, setShowInfographicCropDialog] = useState(false);
  // آخر إنفوجرافيك رُفع من الجهاز (مع رابطه) — يغني نافذة الاقتطاع عن تحميل الرابط
  const [heroLocalFile, setHeroLocalFile] = useState<{ file: File; url: string } | null>(null);
  // أبعاد الإنفوجرافيك الكامل كما تحمّلت في المعاينة
  const [heroNaturalSize, setHeroNaturalSize] = useState<{ w: number; h: number } | null>(null);
  
  // Debug: Track reporterId changes
  useEffect(() => {
    console.log('[ArticleEditor] reporterId state changed to:', reporterId);
  }, [reporterId]);
  
  // Sync infographic state with articleType
  useEffect(() => {
    setIsInfographic(articleType === "infographic");
  }, [articleType]);
  const [imageUrl, setImageUrl] = useState("");
  const [isAiGeneratedImage, setIsAiGeneratedImage] = useState(false);
  const [thumbnailUrl, setThumbnailUrl] = useState("");
  const [thumbnailManuallyDeleted, setThumbnailManuallyDeleted] = useState(false);
  const [heroImageMediaId, setHeroImageMediaId] = useState<string | null>(null);
  const [imageFocalPoint, setImageFocalPoint] = useState<{ x: number; y: number } | null>(null);
  const [keywords, setKeywords] = useState<string[]>([]);
  
  // New fields
  const [newsType, setNewsType] = useState<"breaking" | "regular">("regular");
  const [isFeatured, setIsFeatured] = useState(false);
  // يصبح true فقط حين يضغط المحرر مربع «خبر مميز» بنفسه (lib/articleFeaturedField.ts)
  const featuredTouchedRef = useRef(false);
  const [isReading, setIsReading] = useState(false);
  const [publishType, setPublishType] = useState<"instant" | "scheduled">("instant");
  const [scheduledAt, setScheduledAt] = useState("");
  const [customPublishedAt, setCustomPublishedAt] = useState(""); // For admin backdating
  const [hideFromHomepage, setHideFromHomepage] = useState(false);
  
  // Video Template fields
  const [videoSourceType, setVideoSourceType] = useState<"url" | "upload">("url");
  const [isUploadingVideo, setIsUploadingVideo] = useState(false);
  const [isResolvingVideo, setIsResolvingVideo] = useState(false);
  const [isVideoTemplate, setIsVideoTemplate] = useState(false);
  const [videoUrl, setVideoUrl] = useState("");
  const [videoThumbnailUrl, setVideoThumbnailUrl] = useState("");
  
  // SEO fields
  const [metaTitle, setMetaTitle] = useState("");
  const [metaDescription, setMetaDescription] = useState("");
  
  const [status, setStatus] = useState<"draft" | "published" | "scheduled" | "archived" | typeof BOT_DRAFT_READY_STATUS>("draft");
  const [reviewStatus, setReviewStatus] = useState<string | null>(null);
  const [reviewNotes, setReviewNotes] = useState<string | null>(null);
  const [reviewedAt, setReviewedAt] = useState<string | null>(null);
  const [articleUpdatedAt, setArticleUpdatedAt] = useState<string | null>(null);
  const [pollData, setPollData] = useState<PollData | null>(null);
  const [whatsappCta, setWhatsappCta] = useState<WhatsAppCtaData | null>(null);
  const [republish, setRepublish] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [imageUploadProgress, setImageUploadProgress] = useState<NewsImageUploadProgress>({ phase: "preparing", percent: 0 });
  const [isAnalyzingSEO, setIsAnalyzingSEO] = useState(false);
  const [isClassifying, setIsClassifying] = useState(false);
  const [isGeneratingSocialCards, setIsGeneratingSocialCards] = useState(false);
  const [generatedSocialCards, setGeneratedSocialCards] = useState<{
    twitter?: string;
    instagram?: string;
    facebook?: string;
    whatsapp?: string;
    linkedin?: string;
  } | null>(null);
  const [editorInstance, setEditorInstance] = useState<Editor | null>(null);
  const [showMediaPicker, setShowMediaPicker] = useState(false);
  const [showLogoComposer, setShowLogoComposer] = useState(false);
  const [showAIImageDialog, setShowAIImageDialog] = useState(false);
  const [showOpenAIImageDialog, setShowOpenAIImageDialog] = useState(false);
  const [showInfographicDialog, setShowInfographicDialog] = useState(false);
  const [showStoryCardsDialog, setShowStoryCardsDialog] = useState(false);
  const [showAlbumUploadDialog, setShowAlbumUploadDialog] = useState(false);
  const [showAttachmentUploadDialog, setShowAttachmentUploadDialog] = useState(false);
  const [showFeaturedImageHint, setShowFeaturedImageHint] = useState(true);
  const [albumImages, setAlbumImages] = useState<string[]>([]);
  const [isUploadingAlbumImage, setIsUploadingAlbumImage] = useState(false);
  const [uploadingAlbumProgress, setUploadingAlbumProgress] = useState(0);
  
  // Auto-save states
  const [autoSaveStatus, setAutoSaveStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [lastAutoSaveTime, setLastAutoSaveTime] = useState<Date | null>(null);
  // حالة الحفظ الصادقة (الخادم فقط؛ نسخة المتصفح المحلية لا تُعدّ «حفظًا»)
  const [serverSaving, setServerSaving] = useState(false);
  const [serverSaveFailed, setServerSaveFailed] = useState(false);
  const [lastServerSavedAt, setLastServerSavedAt] = useState<Date | null>(null);
  const [leaveHref, setLeaveHref] = useState<string | null>(null);
  const [showDraftRecoveryDialog, setShowDraftRecoveryDialog] = useState(false);
  const [showProofreadDialog, setShowProofreadDialog] = useState(false);
  const [showSabqAssistant, setShowSabqAssistant] = useState(false);
  const [proofreadIssues, setProofreadIssues] = useState<Array<{
    original: string;
    suggestion: string;
    type: string;
    explanation: string;
  }>>([]);
  const [showTitleProofreadDialog, setShowTitleProofreadDialog] = useState(false);
  const [titleProofreadResult, setTitleProofreadResult] = useState<{
    original: string;
    suggestion: string;
    hasIssues: boolean;
    notes: Array<{ type?: string; explanation?: string }>;
  } | null>(null);
  const [recoveredDraft, setRecoveredDraft] = useState<any>(null);
  const autoSaveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const hasLoadedArticleRef = useRef(false);
  // المسودة التي أنشأها الحفظ التلقائي للتو: النموذج يحمل أحدث نسخة منها، فلا نعرض
  // شاشة التحميل ولا نعيد تعبئة الحقول من الخادم عند الانتقال إلى صفحة التعديل.
  const createdDraftIdRef = useRef<string | null>(null);
  const skipDraftRecoveryIdRef = useRef<string | null>(null);
  
  // Collapsible sections states
  const [focalPointOpen, setFocalPointOpen] = useState(false);
  const [thumbnailOpen, setThumbnailOpen] = useState(false);
  const [smartLinksOpen, setSmartLinksOpen] = useState(false);
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [newsletterOpen, setNewsletterOpen] = useState(false);
  const [imageToolsOpen, setImageToolsOpen] = useState(false);
  const [autoImageOpen, setAutoImageOpen] = useState(false);
  const [albumOpen, setAlbumOpen] = useState(false);
  const [titleCardOpen, setTitleCardOpen] = useState(true);

  // على الديسكتوب أبقِ بطاقة العنوان مفتوحة دائماً
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(min-width: 1024px)");
    const forceOpen = () => {
      if (mq.matches) setTitleCardOpen(true);
    };
    forceOpen();
    mq.addEventListener("change", forceOpen);
    return () => mq.removeEventListener("change", forceOpen);
  }, []);
  
  // Use ref for immediate lock with URL tracking (prevents concurrent uploads even in StrictMode)
  const savingMediaMapRef = useRef<Map<string, Promise<string | null>>>(new Map());
  
  // Request token to track and discard stale responses when hero image changes
  const imageRequestTokenRef = useRef<number>(0);

  // Reset all form state when creating a new article (prevents image/data overlap from previous article)
  useEffect(() => {
    if (!isNewArticle) return;
    setTitle("");
    setSubtitle("");
    setNewsletterSubtitle("");
    setNewsletterExcerpt("");
    setSlug("");
    setContent("");
    setExcerpt("");
    setCategoryId("");
    setRiskLabel("");
    setUpdateReason("");
    setReporterId(NEWSPAPER_ACCOUNT_ID);
    setOpinionAuthorId(null);
    setArticleType(typeParam || "news");
    setWeeklyPhotosData({ photos: Array(7).fill({ imageUrl: "", caption: "", credit: "" }) });
    setPreviousArticleType("news");
    setIsInfographic(false);
    setInfographicType("image");
    setInfographicData(null);
    setInfographicBannerUrl("");
    setIsAiGeneratedInfographicBanner(false);
    setImageUrl("");
    setIsAiGeneratedImage(false);
    setThumbnailUrl("");
    setThumbnailManuallyDeleted(false);
    setHeroImageMediaId(null);
    setImageFocalPoint(null);
    setKeywords([]);
    setNewsType("regular");
    setIsFeatured(false);
    featuredTouchedRef.current = false;
    setIsReading(false);
    setPublishType("instant");
    setScheduledAt("");
    setCustomPublishedAt("");
    setHideFromHomepage(false);
    setVideoSourceType("url");
    setIsVideoTemplate(false);
    setVideoUrl("");
    setVideoThumbnailUrl("");
    setMetaTitle("");
    setMetaDescription("");
    setStatus("draft");
    setPollData(null);
    setRepublish(false);
    setAlbumImages([]);
    setGeneratedSocialCards(null);
    hasLoadedArticleRef.current = false;
    if (editorInstance) {
      editorInstance.commands.setContent("");
    }
  }, [isNewArticle, id]);

  const { toast } = useToast();

  // Check authentication and redirect if needed
  const { user, isLoading: isUserLoading } = useAuth({ redirectToLogin: true });

  // Check if user is a reporter-only - reporters without supervisory roles have restricted AI features
  const isReporter = isContributorRoleOnly(user, "reporter");
  
  // صاحب الدورين (كاتب رأي + مراسل) يختار بين خبر ومقال رأي؛ ولا تُفرض عليه واجهة كاتب الرأي
  // إلا حين يكتب مقال رأي. كاتب الرأي فقط تبقى واجهته مقيدة كما هي.
  const isOpinionAndReporter = isOpinionAndNewsContributor(user);
  const isOpinionAuthor =
    isOpinionOnlyContributor(user) || (isOpinionAndReporter && articleType === "opinion");
  // المحرر الجديد مع «حِبر» خلف مفتاح system_settings.article_editor_v2 (الرجوع فوري بلا نشر).
  // محرر كاتب الرأي له مساره الخاص ولا يتأثر.
  const editorUiFlags = useEditorUiFlags();
  const editorV2 = editorUiFlags.editorV2 && !isOpinionAuthor;
  const canSwitchEditor = hasPermission(user, "system.manage_settings");
  const { hidden: hibrHidden, setHidden: setHibrHidden } = useHibrHidden();
  const editorStageRef = useRef<HTMLDivElement>(null);

  const {
    createBlocked,
    createBlockedReason,
    openMediaLicenseForm,
    mediaLicense: ownMediaLicense,
  } = useMediaLicenseGate();
  const ownSubmissionBlocked = Boolean(ownMediaLicense?.submissionBlocked);

  // منع فتح «مقال/خبر جديد» عبر الرابط المباشر دون ترخيص ساري أو مع ترخيص يحتاج تحديثاً
  const licenseCreateBlockHandledRef = useRef(false);
  useEffect(() => {
    if (!isNewArticle || !createBlocked || licenseCreateBlockHandledRef.current) return;
    licenseCreateBlockHandledRef.current = true;
    toast({
      title: "الترخيص المهني مطلوب",
      description: createBlockedReason || MEDIA_LICENSE_DASHBOARD_WARNING,
      variant: "destructive",
    });
    openMediaLicenseForm();
  }, [isNewArticle, createBlocked, createBlockedReason, openMediaLicenseForm, toast]);

  // Opinion authors (and opinion/column pieces) write "مقال", everyone else "خبر".
  // Drives the editor header wording so a كاتب رأي doesn't see "خبر جديد".
  const isOpinionContext = isOpinionAuthor || articleType === 'opinion' || articleType === 'column';
  const contentNoun = isOpinionContext ? 'مقال' : 'خبر';
  const contentNounAccusative = isOpinionContext ? 'مقالاً' : 'خبراً';

  // Permission check: require articles.create for new articles, articles.edit/edit_any/edit_own for editing.
  // Opinion authors use opinion.* codes (ROLE_PERMISSIONS_MAP) — without them the editor redirects away
  // before the article query can run, which looks like "التعديل لا يجلب البيانات".
  const canAccessEditor = user && (
    hasAnyPermission(
      user,
      "articles.create",
      "articles.edit",
      "articles.edit_any",
      "articles.edit_own",
      "opinion.create",
      "opinion.edit_own",
      "opinion.edit_any",
      "opinion.view",
    )
  );
  
  // Check if user can publish directly (otherwise saves as draft).
  // الناشر الموثوق (auto_publish) يُمنح articles.publish من /api/auth/user،
  // ونحتاط أيضاً بـ publisherAccount.autoPublish إن تأخّر كاش الصلاحيات.
  const canRollbackRevisions = Boolean(
    user && (
      (user.role && (SUPERUSER_ROLE_NAMES as readonly string[]).includes(user.role)) ||
      (user.roles ?? []).some((role) => (SUPERUSER_ROLE_NAMES as readonly string[]).includes(role)) ||
      user.permissions?.includes("*")
    ),
  );
  // حساب وكالة في وضع «بموافقة»: المحرر نفسه، وبدل «نشر» زر «إرسال للمراجعة»
  // يحفظ مسودة ثم يرسلها لطابور الوكالات (/api/publisher/portal/articles/:id/submit).
  // الخادم يرفض النشر بـPUBLISHER_REVIEW_REQUIRED (publishGateRules.decidePublish).
  const publisherAccount = (user as { publisherAccount?: { autoPublish?: boolean } | null } | undefined)
    ?.publisherAccount;
  const agencyNeedsReview = Boolean(
    publisherAccount && publisherAccount.autoPublish !== true && !canRollbackRevisions,
  );
  const canPublish = Boolean(
    !isOpinionAuthor &&
      user &&
      !agencyNeedsReview &&
      (hasPermission(user, PERMISSION_CODES.ARTICLES_PUBLISH) || publisherAccount?.autoPublish === true),
  );
  // يطابق canTakeOverLock في server/routes/articleEditLocks.ts
  const canTakeOverLock = Boolean(
    user &&
      hasPermission(user, PERMISSION_CODES.ARTICLES_PUBLISH) &&
      hasPermission(user, PERMISSION_CODES.ARTICLES_EDIT_ANY),
  );
  const [showTakeOverDialog, setShowTakeOverDialog] = useState(false);
  const isContributorRole =
    !canPublish &&
    (user?.role === "reporter" ||
      user?.role === "opinion_author" ||
      (user?.roles?.includes("reporter") ?? false) ||
      (user?.roles?.includes("opinion_author") ?? false));

  const submitReviewMutation = useMutation({
    mutationFn: async (articleId?: string) => {
      const targetId = articleId || id;
      if (!targetId) throw new Error("معرّف المقال غير متوفر");
      return apiRequest(`/api/my/articles/${targetId}/submit-review`, { method: "POST" });
    },
    onSuccess: (data, articleId) => {
      const resolvedId = articleId || id;
      setReviewStatus("pending_review");
      // submit-review bumps updatedAt; track it so the next save isn't a false version conflict.
      if (data?.updatedAt) {
        setArticleUpdatedAt(
          typeof data.updatedAt === "string" ? data.updatedAt : new Date(data.updatedAt).toISOString(),
        );
      }
      if (resolvedId) {
        markArticleSubmittedInAnalyticsCache(queryClient, {
          id: resolvedId,
          reviewStatus: data?.reviewStatus ?? "pending_review",
          status: data?.status,
          updatedAt: data?.updatedAt ?? articleUpdatedAt,
        });
        invalidateContributorAnalytics(queryClient);
      }
    },
    onError: (error: any) => {
      toast({
        title: "خطأ",
        description: error.message || "فشل إرسال المحتوى للمراجعة",
        variant: "destructive",
      });
    },
  });
  
  // Permission checks for article editor features
  // يطابق صلاحية POST /api/admin/articles/:id/versions/:versionId/restore
  const canRestoreVersions = Boolean(user && hasPermission(user, PERMISSION_CODES.ARTICLES_EDIT_ANY));
  const canUseAIGenerate = user && hasPermission(user, PERMISSION_CODES.ARTICLES_AI_GENERATE);
  const canSchedule = Boolean(!isOpinionAuthor && user && hasPermission(user, PERMISSION_CODES.ARTICLES_SCHEDULE));
  const canUsePolls = user && hasPermission(user, PERMISSION_CODES.ARTICLES_POLLS);
  const canUseSmartLinks = user && hasPermission(user, PERMISSION_CODES.ARTICLES_SMART_LINKS);
  const canGenerateImages = user && hasPermission(user, PERMISSION_CODES.ARTICLES_GENERATE_IMAGES);
  const canUseInfographics = user && hasPermission(user, PERMISSION_CODES.ARTICLES_INFOGRAPHICS);
  // وضع الإنفوجرافيك: الصورة البارزة = الإنفوجرافيك الكامل (بلا قص)، وصورة الواجهة 16:9 بجانبها
  const isInfographicMode = articleType === "infographic" && !isOpinionAuthor;
  const canUseNewsType = user && hasPermission(user, PERMISSION_CODES.ARTICLES_NEWS_TYPE);
  const canUseComprehensiveEdit = user && hasPermission(user, PERMISSION_CODES.ARTICLES_COMPREHENSIVE_EDIT);
  const canUseContentTypeSelector = user && hasPermission(user, PERMISSION_CODES.ARTICLES_CONTENT_TYPE_SELECTOR);
  const canHideFromHomepage = user && hasPermission(user, PERMISSION_CODES.ARTICLES_HIDE_HOMEPAGE);
  
  // Check if user can backdate articles (any superuser-tier role + chief_editor).
  // SUPERUSER_ROLE_NAMES covers admin/superadmin/system_admin/system.admin — a
  // hand-rolled list here previously omitted system_admin and hid the feature.
  const backdateRoles: string[] = [...SUPERUSER_ROLE_NAMES, 'chief_editor'];
  const canBackdateArticles = user && (
    backdateRoles.includes(user.role ?? "") ||
    (user.roles && user.roles.some((r: any) =>
      backdateRoles.includes(r.name || r)
    ))
  );
  
  // Redirect to dashboard if user doesn't have permission
  useEffect(() => {
    if (!isUserLoading && user && !canAccessEditor) {
      toast({
        title: "غير مصرح",
        description: "ليس لديك صلاحية الوصول إلى محرر المقالات",
        variant: "destructive",
      });
      navigate("/dashboard");
    }
  }, [isUserLoading, user, canAccessEditor, navigate, toast]);

  // Live editor presence: heartbeat while this editor is open so other admins
  // can see who is currently writing what. Disabled for opinion authors who
  // edit in their own restricted flow.
  const presenceSummary = (() => {
    const fromExcerpt = (excerpt || "").trim();
    if (fromExcerpt) return fromExcerpt.slice(0, 80);
    const stripped = (content || "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
    return stripped.slice(0, 80);
  })();
  const presenceTitle = (title || "").trim().slice(0, 200) || "خبر بدون عنوان";
  const { coEditors } = useEditorPresence({
    enabled: !!user && !isUserLoading && !!canAccessEditor && !isOpinionAuthor,
    articleId: !isNewArticle && id ? id : null,
    articleTitle: presenceTitle,
    articleSummary: presenceSummary,
    currentUserId: user?.id ?? null,
  });

  // التنقل بين «خبر جديد» و«مقال رأي جديد» يبقى على نفس الصفحة؛ عند تغيّر ?type=
  // (بما فيه إزالته) نطبّق النوع الجديد، والافتراضي خبر. أول تحميل يتولاه تأثير التصفير.
  const lastTypeParamRef = useRef(typeParam);
  useEffect(() => {
    if (lastTypeParamRef.current === typeParam) return;
    lastTypeParamRef.current = typeParam;
    if (isNewArticle) setArticleType(typeParam || "news");
  }, [isNewArticle, typeParam]);

  // Opinion author restrictions: force articleType to "opinion" and auto-set author
  useEffect(() => {
    if (isOpinionAuthor && user) {
      // Force article type to opinion
      if (articleType !== "opinion") {
        setArticleType("opinion");
      }
      // Auto-set the opinion author to current user
      if (!opinionAuthorId && user.id) {
        setOpinionAuthorId(user.id);
      }
    }
  }, [isOpinionAuthor, user, articleType, opinionAuthorId]);

  // Reporter restrictions: force articleType to "news" if they don't have content type selector permission
  // Exception: if reporter also has opinion_author role, they can use opinion type
  useEffect(() => {
    if (isReporter && !isOpinionAuthor && !canUseContentTypeSelector && user) {
      // Force article type to news for reporters without content selector permission
      if (articleType !== "news" && articleType !== "infographic") {
        setArticleType("news");
      }
    }
  }, [isReporter, isOpinionAuthor, canUseContentTypeSelector, user, articleType]);

  const { data: allCategoriesRaw, isLoading: isCategoriesLoading } = useQuery<Category[]>({
    queryKey: ["/api/categories"],
  });
  const allCategories = Array.isArray(allCategoriesRaw) ? allCategoriesRaw : [];

  // Filter to show only core categories (exclude smart, dynamic, seasonal)
  // Opinion authors see all core categories just like other users
  const categoryChoices = editorialCategoryChoices(allCategories, categoryId);
  const categories = categoryId && !categoryChoices.some((cat) => cat.id === categoryId)
    ? [{ id: categoryId, nameAr: "التصنيف الحالي" } as Category, ...categoryChoices]
    : categoryChoices;

  // Load via /api/admin/articles/:id (same surface as save PATCH/POST) — the legacy
  // /api/dashboard/articles/:id path uses a heavier getArticleById join that can stall
  // and left the form empty with no loading/error UI.
  const {
    data: article,
    isLoading: isArticleLoading,
    isError: isArticleError,
    isFetched: isArticleFetched,
    refetch: refetchArticle,
    error: articleError,
  } = useQuery<ArticleWithDetails>({
    queryKey: isNewArticle ? ["article-editor-new"] : ["/api/admin/articles", id],
    enabled: !isNewArticle && !!user && !!id && !isUserLoading,
    refetchOnMount: true,
    staleTime: 0,
  });

  // النشر نيابة عن الناشرين: من يرى حقل «الناشر» وما يختار منه (الخادم يقرر).
  const { data: publisherChoicesRaw } = useQuery<PublisherChoicesResponse | null>({
    queryKey: ["/api/publisher-choices"],
    enabled: !!user && !isUserLoading,
    staleTime: 60_000,
  });
  const publisherChoices = publisherChoicesRaw?.mode === "choose" ? publisherChoicesRaw : null;
  useEffect(() => {
    if (!isNewArticle || !publisherChoices || onBehalfPublisherId !== undefined) return;
    setOnBehalfPublisherId(publisherChoices.defaultPublisherId ?? null);
  }, [isNewArticle, publisherChoices, onBehalfPublisherId]);

  // Fetch media assets for this article
  const { data: mediaAssetsRaw, refetch: refetchMediaAssets } = useQuery<any[]>({
    // fresh: قائمة المرفقات في المحرر تُقرأ بلا كاش، فلا يعود مرفق حُذف للتو
    queryKey: ["/api/articles", article?.id, "media-assets", { fresh: "1" }],
    enabled: !isNewArticle && !!article?.id,
  });
  const mediaAssets = Array.isArray(mediaAssetsRaw) ? mediaAssetsRaw : [];
  // يشمل اليتامى بلا URL — الفلترة القديمة كانت تخفي المرفق فلا يظهر زر الحذف.
  const editableAttachments = listEditableAttachments(mediaAssets);

  // مقالات الرأي: اليوم الأسبوعي المخصص لكاتب المقال — يعبّئ الجدولة تلقائياً للمحررين فقط (وليس لكاتب الرأي)
  const writerSlotPrefillRef = useRef<string | null>(null);
  const { data: writerSlotData } = useQuery<{
    suggestion: { weekday: number; publishTime: string; nextSlot: string } | null;
  }>({
    queryKey: [`/api/opinion-writers/${opinionAuthorId}/next-slot`, { excludeArticleId: id || "" }],
    enabled: Boolean(!isOpinionAuthor && canSchedule && articleType === "opinion" && opinionAuthorId),
    staleTime: 60 * 1000,
  });

  useEffect(() => {
    if (isOpinionAuthor || !canSchedule || articleType !== "opinion" || !opinionAuthorId) return;
    const suggestion = writerSlotData?.suggestion;
    if (!suggestion?.nextSlot) return;
    if (writerSlotPrefillRef.current === opinionAuthorId) return;
    if (article && article.status !== "draft") return;
    if (publishType === "scheduled" || scheduledAt) return;
    writerSlotPrefillRef.current = opinionAuthorId;
    const d = new Date(suggestion.nextSlot);
    const pad = (n: number) => String(n).padStart(2, "0");
    setPublishType("scheduled");
    setScheduledAt(
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`,
    );
  }, [isOpinionAuthor, canSchedule, articleType, opinionAuthorId, writerSlotData, article, publishType, scheduledAt]);

  // بوابة اليوم الأسبوعي: كاتب رأي بلا يوم محدد يختاره من حوار في مكانه
  // (دون مغادرة المحرر وفقدان المسودة)، ثم يُستكمل الإرسال تلقائياً.
  const { data: writerOwnSchedule } = useQuery<{
    banner?: { weekday: number; publishTime: string; nextPublishAt: string } | null;
    canChoose?: boolean;
    dayLoads?: number[];
    activeArticle?: {
      id: string;
      title: string;
      stage: "scheduled" | "pending_review" | "approved";
      scheduledAt: string | null;
    } | null;
  }>({
    queryKey: ["/api/opinion-author/schedule"],
    enabled: Boolean(isOpinionAuthor),
    staleTime: 30 * 1000,
  });
  const [showDayGate, setShowDayGate] = useState(false);
  const dayGateContinueRef = useRef(false);
  const justSubmittedOpinionRef = useRef(false);
  const hasBlockingActiveOpinionArticle = Boolean(
    isOpinionAuthor &&
      writerOwnSchedule?.activeArticle &&
      (isNewArticle || writerOwnSchedule.activeArticle.id !== id),
  );

  // ملاحظة المحرر لكاتب الرأي: إن اقتبست جملة من المقال نظلّل فقرتها مرة عند الفتح.
  // يُعاد التظليل بعد كل تغيير في النص لأن المحرر قد يعيد رسم الفقرة فيسقط الصنف.
  useEffect(() => {
    if (!isOpinionAuthor || reviewStatus !== "needs_changes" || !reviewNotes || !editorInstance) return;
    const timer = window.setTimeout(() => {
      const passage = findQuotedPassage(reviewNotes, editorInstance.getText());
      if (passage) highlightPassageInEditor(editorInstance, passage, { scroll: false });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [isOpinionAuthor, reviewStatus, reviewNotes, editorInstance, content]);

  const handleSubmitForReviewGated = () => {
    if (hasBlockingActiveOpinionArticle && writerOwnSchedule?.activeArticle) {
      const active = writerOwnSchedule.activeArticle;
      toast({
        title: active.stage === "scheduled" ? "يوجد مقال مجدول للنشر" : "يوجد مقال بانتظار المراجعة والجدولة",
        description:
          active.stage === "scheduled"
            ? `مقالتك «${active.title}» مجدولة للنشر حالياً. لا يمكن إرسال مقالة جديدة حتى يُنشر المقال الحالي.`
            : `مقالتك «${active.title}» في انتظار مراجعة هيئة التحرير والجدولة. لا يمكن إرسال مقالة جديدة حالياً.`,
        variant: "destructive",
      });
      return;
    }
    if (isOpinionAuthor && writerOwnSchedule?.canChoose) {
      dayGateContinueRef.current = true;
      setShowDayGate(true);
      return;
    }
    void handleSaveAndSubmitForReview();
  };

  useEffect(() => {
    if (!showDayGate) return;
    // ثبّت الكاتب يومه من داخل الحوار — أغلقه، وأكمل الإرسال إن كان قد بدأه
    // بعد التثبيت يعيد /api/opinion-author/schedule «banner» بلا canChoose (undefined لا false)،
    // فكان الشرط === false لا يتحقق: تبقى نافذة اليوم مفتوحة ولا يُرسل المقال رغم تثبيت اليوم.
    if (writerOwnSchedule && !writerOwnSchedule.canChoose) {
      const shouldSubmit = dayGateContinueRef.current;
      dayGateContinueRef.current = false;
      setShowDayGate(false);
      if (shouldSubmit) void handleSaveAndSubmitForReview();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [writerOwnSchedule, showDayGate]);

  // Fetch existing social cards for this article
  const { data: existingSocialCardsRaw } = useQuery<Array<{ platform: string; imageUrl: string }>>({
    queryKey: ["/api/visual-ai/social-cards/article", id],
    enabled: !isNewArticle && !!id,
  });
  const existingSocialCards = Array.isArray(existingSocialCardsRaw) ? existingSocialCardsRaw : [];

  // Load existing social cards into state when fetched
  useEffect(() => {
    if (existingSocialCards.length > 0 && !generatedSocialCards) {
      const cardsMap: {
        twitter?: string;
        instagram?: string;
        facebook?: string;
        whatsapp?: string;
        linkedin?: string;
      } = {};
      existingSocialCards.forEach(card => {
        if (card.platform === 'twitter' || card.platform === 'instagram' || 
            card.platform === 'facebook' || card.platform === 'whatsapp' || 
            card.platform === 'linkedin') {
          cardsMap[card.platform] = card.imageUrl;
        }
      });
      setGeneratedSocialCards(cardsMap);
    }
  }, [existingSocialCards]);

  // ===== Article Edit Lock Management =====
  // Extracted to hooks/useArticleEditLock.ts (refactor: article-editor-split)
  // «قفل المسودات»: مسودة مقفلة عند زميل تُفتح للقراءة فقط، بلا قفل تحرير ولا حفظ تلقائي.
  const draftLockedByOther = !isNewArticle && Boolean(article?.id) && draftLockBlocksUser(article as DraftLockFields, user?.id);
  const isSystemAdmin = !!user?.permissions?.includes("*");
  const { lockStatus, isLockedByOther: editLockedByOther, takeOverLock, isTakingOverLock } = useArticleEditLock({
    articleId: id,
    isNewArticle,
    user,
    isUserLoading,
    // ننتظر المادة أولًا حتى لا نطلب قفل تحرير على مسودة مقفلة عند زميل
    skipAcquire: draftLockedByOther || (!isNewArticle && !article?.id),
  });
  const isLockedByOther = editLockedByOther || draftLockedByOther;

  // Load article data when editing
  useEffect(() => {
    // Guard: ignore list payloads / mismatched ids (can happen if queryKey briefly lacked id)
    if (!article || isNewArticle || Array.isArray(article) || !article.id || (id && article.id !== id)) {
      return;
    }
    if (createdDraftIdRef.current === article.id) {
      createdDraftIdRef.current = null;
      skipDraftRecoveryIdRef.current = article.id;
      if (article.slug) setSlug((prev) => prev || article.slug);
      setStatus(article.status as any);
      setReviewStatus((article as any).reviewStatus ?? null);
      setReviewNotes((article as any).reviewNotes ?? null);
      setReviewedAt((article as any).reviewedAt ?? null);
      setArticleUpdatedAt((article as any).updatedAt ?? null);
      hasLoadedArticleRef.current = true;
      return;
    }
      console.log('[ArticleEditor] Loading article data:', {
        articleId: article.id,
        reporterId: article.reporterId,
        reporterIdType: typeof article.reporterId,
        authorId: article.authorId,
        author: article.author,
      });
      setTitle(article.title);
      setSubtitle(article.subtitle || "");
      setNewsletterSubtitle(article.newsletterSubtitle || "");
      setNewsletterExcerpt(article.newsletterExcerpt || "");
      setSlug(article.slug);
      setContent(article.content);
      setExcerpt(article.excerpt || "");
      setCategoryId(article.categoryId || "");
      setRiskLabel((article.riskLabel as PublishFirstRiskLabel) || "");
      setUpdateReason("");
      // Use reporterId as is - system supports various ID formats (nanoid, UUID, etc.)
      const validReporterId = article.reporterId || null;
      console.log('[ArticleEditor] Setting reporterId:', {
        original: article.reporterId,
        validated: validReporterId,
      });
      setReporterId(validReporterId);
      setOnBehalfPublisherId((article as { publisherId?: string | null }).publisherId ?? null);
      // Set opinionAuthorId from article.authorId for opinion articles
      if (article.articleType === "opinion") {
        setOpinionAuthorId(article.authorId || null);
      }
      // Validate imageUrl - accept http/https URLs or relative paths starting with /
      const validImageUrl = article.imageUrl && (
        article.imageUrl.match(/^https?:\/\/.+/) || article.imageUrl.startsWith('/')
      ) ? article.imageUrl : "";
      setImageUrl(validImageUrl);
      // Set AI generated image flag from article data
      setIsAiGeneratedImage((article as any).isAiGeneratedImage || false);
      // Set thumbnailUrl if available
      const validThumbnailUrl = (article as any).thumbnailUrl && (
        (article as any).thumbnailUrl.match(/^https?:\/\/.+/) || (article as any).thumbnailUrl.startsWith('/')
      ) ? (article as any).thumbnailUrl : "";
      setThumbnailUrl(validThumbnailUrl);
      setThumbnailManuallyDeleted((article as any).thumbnailManuallyDeleted || false);
      setImageFocalPoint((article as any).imageFocalPoint || null);
      const loadedAlbum = Array.isArray((article as any).albumImages) ? (article as any).albumImages : [];
      setAlbumImages(loadedAlbum);
      // ألبوم مطوي افتراضياً كان يخفي صوراً موجودة — افتحه إن وُجدت صور.
      if (loadedAlbum.length > 0) setAlbumOpen(true);
      const loadedArticleType = (article.articleType as any) || "news";
      setArticleType(loadedArticleType);
      // Handle infographic type
      if (loadedArticleType === "infographic") {
        setIsInfographic(true);
        setPreviousArticleType("news"); // Default fallback
        // Load data infographic fields
        setInfographicType((article as any).infographicType || "image");
        setInfographicData((article as any).infographicData || null);
        // Load infographic banner fields
        const validBannerUrl = (article as any).infographicBannerUrl && (
          (article as any).infographicBannerUrl.match(/^https?:\/\/.+/) || (article as any).infographicBannerUrl.startsWith('/')
        ) ? (article as any).infographicBannerUrl : "";
        setInfographicBannerUrl(validBannerUrl);
        setIsAiGeneratedInfographicBanner((article as any).isAiGeneratedInfographicBanner || false);
      } else {
        setIsInfographic(false);
        setPreviousArticleType(loadedArticleType);
      }
      // Load weekly photos data if present
      if ((article as any).weeklyPhotosData?.photos) {
        setWeeklyPhotosData((article as any).weeklyPhotosData);
      }
      {
        const wa = (article as any).whatsappCta;
        if (wa && typeof wa === "object" && wa.enabled && wa.phone) {
          setWhatsappCta({
            enabled: true,
            phone: String(wa.phone),
            phrase: String(wa.phrase || "تواصل معنا عبر واتساب"),
            message: wa.message ? String(wa.message) : undefined,
            placement: wa.placement === "inline" ? "inline" : "end",
          });
        } else {
          setWhatsappCta(null);
        }
      }
      // Load newsType - convert "featured" to "regular" since isFeatured is now separate
      const loadedNewsType = (article.newsType as any) || "regular";
      setNewsType(loadedNewsType === "featured" ? "regular" : loadedNewsType);
      // Load isFeatured separately
      setIsFeatured(article.isFeatured || false);
      featuredTouchedRef.current = false;
      // Load isReading
      setIsReading(article.isReading || false);
      // For published articles, always reset publishType to "instant" to avoid re-scheduling
      // Only keep "scheduled" for articles that are still in scheduled status
      const savedPublishType = (article.publishType as any) || "instant";
      setPublishType(article.status === "published" ? "instant" : savedPublishType);
      if (article.scheduledAt && article.status !== "published") {
        const d = new Date(article.scheduledAt);
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        const hours = String(d.getHours()).padStart(2, '0');
        const minutes = String(d.getMinutes()).padStart(2, '0');
        setScheduledAt(`${year}-${month}-${day}T${hours}:${minutes}`);
      } else {
        setScheduledAt("");
      }
      setHideFromHomepage(article.hideFromHomepage || false);
      // Video template fields
      setIsVideoTemplate((article as any).isVideoTemplate || false);
      setVideoUrl((article as any).videoUrl || "");
      setVideoThumbnailUrl((article as any).videoThumbnailUrl || "");
      // Validate SEO fields - truncate if too long (legacy data cleanup)
      const validMetaTitle = article.seo?.metaTitle 
        ? article.seo.metaTitle.substring(0, 70) 
        : "";
      const validMetaDescription = article.seo?.metaDescription 
        ? article.seo.metaDescription.substring(0, 160) 
        : "";
      setMetaTitle(validMetaTitle);
      setMetaDescription(validMetaDescription);
      setKeywords(article.seo?.keywords || []);
      setStatus(article.status as any);
      setReviewStatus((article as any).reviewStatus ?? null);
      setReviewNotes((article as any).reviewNotes ?? null);
      setReviewedAt((article as any).reviewedAt ?? null);
      setArticleUpdatedAt((article as any).updatedAt ?? null);
      hasLoadedArticleRef.current = true;
      
      // Load existing poll for this article
      if (article.id) {
        fetch(apiUrl(`/api/polls/article/${article.id}`), { credentials: "include" })
          .then(res => res.ok ? res.json() : null)
          .then(poll => {
            if (poll && poll.question) {
              setPollData({
                enabled: poll.isActive,
                question: poll.question,
                options: poll.options?.map((o: any) => o.text) || [],
              });
            }
          })
          .catch(err => console.error('[ArticleEditor] Error loading poll:', err));
      }
  }, [article, isNewArticle, id]);

  // Stable per article so reopening from the dashboard finds the same browser copy.
  // A legacy ?localDraft= id is read once and copied onto that key; we no longer mint a new one.
  const [legacyDraftId] = useState(() => new URL(window.location.href).searchParams.get("localDraft"));
  const autoSaveKey = user?.id
    ? stableLocalDraftKey(user.id, isNewArticle ? null : id)
    : null;

  // Function to save draft to localStorage
  const saveDraftToLocalStorage = useCallback(() => {
    // Only save if there's meaningful content
    if (!autoSaveKey || (isNewArticle && !title && !content)) {
      return;
    }

    const draftData = {
      title,
      subtitle,
      slug,
      content,
      excerpt,
      categoryId,
      reporterId,
      opinionAuthorId,
      articleType,
      imageUrl,
      thumbnailUrl,
      albumImages,
      imageFocalPoint,
      keywords,
      newsType,
      isReading,
      publishType,
      scheduledAt,
      hideFromHomepage,
      isVideoTemplate,
      videoUrl,
      videoThumbnailUrl,
      metaTitle,
      metaDescription,
      savedAt: new Date().toISOString(),
    };

    try {
      localStorage.setItem(autoSaveKey, JSON.stringify(draftData));
      setAutoSaveStatus("saved");
      setLastAutoSaveTime(new Date());
      console.log('[Auto-save] Draft saved to localStorage');
    } catch (error) {
      console.error('[Auto-save] Failed to save draft:', error);
    }
  }, [
    autoSaveKey, isNewArticle, title, subtitle, slug, content, excerpt, categoryId,
    reporterId, opinionAuthorId, articleType, imageUrl, thumbnailUrl, 
    albumImages, imageFocalPoint, keywords, newsType, isReading, publishType, scheduledAt, 
    hideFromHomepage, isVideoTemplate, videoUrl, videoThumbnailUrl, metaTitle, metaDescription
  ]);

  // Function to clear draft from localStorage
  const clearDraftFromLocalStorage = useCallback(() => {
    try {
      if (autoSaveKey) localStorage.removeItem(autoSaveKey);
      console.log('[Auto-save] Draft cleared from localStorage');
    } catch (error) {
      console.error('[Auto-save] Failed to clear draft:', error);
    }
  }, [autoSaveKey]);

  // Function to restore draft from localStorage
  const restoreDraftFromLocalStorage = useCallback((draft: any) => {
    if (draft.title !== undefined) setTitle(draft.title);
    if (draft.subtitle !== undefined) setSubtitle(draft.subtitle);
    if (draft.slug !== undefined) setSlug(draft.slug);
    if (draft.content !== undefined) setContent(draft.content);
    if (draft.excerpt !== undefined) setExcerpt(draft.excerpt);
    if (draft.categoryId !== undefined) setCategoryId(draft.categoryId);
    if (draft.reporterId !== undefined) setReporterId(draft.reporterId);
    if (draft.opinionAuthorId !== undefined) setOpinionAuthorId(draft.opinionAuthorId);
    if (draft.articleType !== undefined) setArticleType(draft.articleType);
    if (draft.imageUrl !== undefined) setImageUrl(draft.imageUrl);
    if (draft.thumbnailUrl !== undefined) setThumbnailUrl(draft.thumbnailUrl);
    if (draft.albumImages && Array.isArray(draft.albumImages)) setAlbumImages(draft.albumImages);
    if (draft.imageFocalPoint !== undefined) setImageFocalPoint(draft.imageFocalPoint);
    if (draft.keywords !== undefined) setKeywords(draft.keywords);
    if (draft.newsType !== undefined) setNewsType(draft.newsType === "featured" ? "regular" : draft.newsType);
    // «مميز» لا يُستعاد من نسخة المتصفح: قرار ظهور لا يُطبّق إلا بضغطة المحرر.
    if (draft.isReading !== undefined) setIsReading(draft.isReading);
    if (draft.publishType !== undefined) setPublishType(draft.publishType);
    if (draft.scheduledAt !== undefined) setScheduledAt(draft.scheduledAt);
    if (draft.hideFromHomepage !== undefined) setHideFromHomepage(draft.hideFromHomepage);
    if (draft.isVideoTemplate !== undefined) setIsVideoTemplate(draft.isVideoTemplate);
    if (draft.videoUrl !== undefined) setVideoUrl(draft.videoUrl);
    if (draft.videoThumbnailUrl !== undefined) setVideoThumbnailUrl(draft.videoThumbnailUrl);
    if (draft.metaTitle !== undefined) setMetaTitle(draft.metaTitle);
    if (draft.metaDescription !== undefined) setMetaDescription(draft.metaDescription);
    
    toast({
      title: "تم استعادة المسودة",
      description: "تم استعادة المحتوى المحفوظ تلقائياً",
    });
  }, [toast]);

  // Check for saved draft on mount (only for new articles or after article is loaded).
  // Age does not discard the copy — reopening from the dashboard or another day still prompts.
  useEffect(() => {
    if (!user?.id || !(isNewArticle || hasLoadedArticleRef.current)) return;
    if (!isNewArticle && id && skipDraftRecoveryIdRef.current === id) {
      skipDraftRecoveryIdRef.current = null;
      return;
    }
    try {
      const found = readMigratedLocalDraft(localStorage, {
        userId: user.id,
        articleId: isNewArticle ? null : id,
        legacyDraftId,
      });
      if (legacyDraftId) {
        const url = new URL(window.location.href);
        if (url.searchParams.has("localDraft")) {
          url.searchParams.delete("localDraft");
          window.history.replaceState(window.history.state, "", url);
        }
      }
      if (!found.raw) return;
      const draft = JSON.parse(found.raw);
      if (!draftIsStillRestorable(draft.savedAt)) return;
      if (isNewArticle) {
        if (draft.title || draft.content) {
          setRecoveredDraft(draft);
          setShowDraftRecoveryDialog(true);
        }
      } else if (
        article &&
        draftDiffersFromArticle(draft, article, draftCompareIgnoredKeys(draft.savedAt, (article as any).updatedAt))
      ) {
        setRecoveredDraft(draft);
        setShowDraftRecoveryDialog(true);
      }
    } catch (error) {
      console.error('[Auto-save] Failed to check for saved draft:', error);
    }
  }, [autoSaveKey, isNewArticle, article, user?.id, id, legacyDraftId]);

  // Auto-save effect - save every 30 seconds when there are changes
  useEffect(() => {
    // Don't auto-save while loading or if nothing has been typed
    if (isNewArticle && !title && !content) {
      return;
    }

    // Clear existing timeout
    if (autoSaveTimeoutRef.current) {
      clearTimeout(autoSaveTimeoutRef.current);
    }

    // Set status to indicate pending save
    setAutoSaveStatus("saving");

    // Set new timeout to save after 5 seconds of inactivity
    autoSaveTimeoutRef.current = setTimeout(() => {
      saveDraftToLocalStorage();
    }, 5000);

    return () => {
      if (autoSaveTimeoutRef.current) {
        clearTimeout(autoSaveTimeoutRef.current);
      }
    };
  }, [
    title, subtitle, content, excerpt, categoryId, articleType,
    imageUrl, thumbnailUrl, keywords, newsType, metaTitle, metaDescription,
    saveDraftToLocalStorage
  ]);

  // «تغييرات غير محفوظة»: نقارن ما في الشاشة بآخر ما حُفظ على الخادم. الحقول التي يحفظها
  // الحفظ التلقائي منفصلة عن البقية، لأن الحفظ التلقائي لا يحفظ خيارات النشر.
  const autosavedSignature = fieldsSignature({
    title, subtitle, content, excerpt, slug, categoryId, articleType, imageUrl,
    metaTitle, metaDescription, keywords,
  });
  const otherFieldsSignature = fieldsSignature({
    isFeatured, newsType, hideFromHomepage, isReading, publishType, scheduledAt,
    thumbnailUrl, isVideoTemplate, videoUrl, reporterId, opinionAuthorId, albumImages, imageFocalPoint,
  });
  const savedAutosavedSigRef = useRef<string | null>(null);
  const savedOtherSigRef = useRef<string | null>(null);
  const pendingAutosavedSigRef = useRef<string | null>(null);
  const baselineSettleUntilRef = useRef(0);
  const editorHydrated = isNewArticle || Boolean(article?.id);
  useEffect(() => {
    if (!editorHydrated) return;
    // نافذة استقرار قصيرة بعد الفتح: تعبئة الحقول وتطبيع المحرر لا تُعدّ تعديلًا.
    if (savedAutosavedSigRef.current === null) baselineSettleUntilRef.current = Date.now() + 2000;
    if (Date.now() <= baselineSettleUntilRef.current) {
      savedAutosavedSigRef.current = autosavedSignature;
      savedOtherSigRef.current = otherFieldsSignature;
    }
  }, [editorHydrated, autosavedSignature, otherFieldsSignature]);
  const markAllFieldsSaved = () => {
    savedAutosavedSigRef.current = autosavedSignature;
    savedOtherSigRef.current = otherFieldsSignature;
    setServerSaveFailed(false);
    setLastServerSavedAt(new Date());
  };
  const hasUnsavedChanges =
    savedAutosavedSigRef.current !== null &&
    (autosavedSignature !== savedAutosavedSigRef.current || otherFieldsSignature !== savedOtherSigRef.current);

  const serverAutosave = useArticleServerAutosave({
    enabled: Boolean(user?.id) && (isNewArticle || Boolean(article?.id)) && !draftLockedByOther,
    isNewArticle,
    articleId: id,
    userId: user?.id,
    status,
    reviewStatus,
    localDraftKey: autoSaveKey,
    fields: {
      title,
      content,
      excerpt,
      slug,
      categoryId,
      articleType,
      imageUrl,
      subtitle,
      metaTitle,
      metaDescription,
      keywords,
      reporterId,
      opinionAuthorId,
      expectedUpdatedAt: articleUpdatedAt,
    },
    onDraftCreated: (articleId) => {
      // replace + keepScroll: تغيير الرابط فقط، دون إعادة تحميل المحرر أو القفز لأعلى الصفحة
      createdDraftIdRef.current = articleId;
      navigate(`/dashboard/articles/${articleId}/edit`, { replace: true, state: { keepScroll: true } });
    },
    onServerSaved: (updatedAt) => {
      if (updatedAt) setArticleUpdatedAt(updatedAt);
      setLastAutoSaveTime(new Date());
      if (pendingAutosavedSigRef.current !== null) savedAutosavedSigRef.current = pendingAutosavedSigRef.current;
      setServerSaveFailed(false);
      setLastServerSavedAt(new Date());
    },
    onActivity: (phase) => {
      if (phase === "saving") pendingAutosavedSigRef.current = autosavedSignature;
      setServerSaving(phase === "saving");
      if (phase === "failed") {
        setServerSaveFailed(true);
        setAutoSaveStatus("idle");
        return;
      }
      if (phase === "saving" || phase === "saved") setAutoSaveStatus(phase);
    },
  });

  // تنبيه المغادرة مع تغييرات غير محفوظة: إغلاق التبويب/التحديث (تنبيه المتصفح)،
  // وروابط اللوحة الداخلية (نافذة «لديك تغييرات لم تُحفظ»).
  const leaveGuardRef = useRef(false);
  // يبقى فعالًا حتى يتأكد الحفظ (لا يُرفع لمجرد أن طلب حفظ جارٍ).
  leaveGuardRef.current = hasUnsavedChanges;
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!leaveGuardRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    const onLinkClick = (event: MouseEvent) => {
      if (!leaveGuardRef.current) return;
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor || (anchor.target && anchor.target !== "_self") || anchor.hasAttribute("download")) return;
      const href = anchor.getAttribute("href");
      if (!isGuardedInternalHref(href, window.location.pathname)) return;
      event.preventDefault();
      event.stopPropagation();
      setLeaveHref(href);
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onLinkClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onLinkClick, true);
    };
  }, []);

  // حاجز الحقوق: معرّف الصورة التي أوقفت النشر، وتجاوزٌ لمرة واحدة بعد
  // قرار المحرر (توثيق أو نشر واعٍ بدون توثيق)
  const [rightsGateMediaId, setRightsGateMediaId] = useState<string | null>(null);
  const rightsGateBypassRef = useRef(false);

  // اختيار صورة من المكتبة (من المنتقي أو من شريط الاقتراحات): يضبط الحالة
  // ويُظهر تنبيهًا فقاعيًا بنواقص الصورة (نص بديل/حقوق/محتوى حسّاس) إن وُجدت
  const applyLibraryImage = (media: MediaFile) => {
    // Use url (display URL) which is either https:// or proxy URL —
    // originalUrl might be gs:// which browsers can't display
    setImageUrl(media.url);
    setIsAiGeneratedImage((media as any).isAiGenerated || false);
    setHeroImageMediaId(media.id);
    const mediaNotes: string[] = [];
    if (!media.altText) {
      mediaNotes.push("بلا نص بديل — بعد حفظ الخبر استخدم زر «وصف وتعليق ذكي»");
    }
    if (!media.rightsVerified && !media.creditText) {
      mediaNotes.push("حقوق الاستخدام غير موثّقة — يمكن توثيقها من مكتبة الوسائط");
    }
    if (media.aiHasSensitiveContent) {
      mediaNotes.push("قد تحتوي محتوى حسّاسًا بحسب التحليل الذكي");
    }
    if (mediaNotes.length > 0) {
      toast({
        title: "تم اختيار الصورة — يوجد تنبيه",
        description: mediaNotes.join(" · "),
        duration: 9000,
      });
    } else {
      toast({
        title: "تم اختيار الصورة",
        description: "تم إضافة الصورة من المكتبة",
      });
    }
  };

  // تذكير فقاعي (مرة واحدة لكل جلسة تحرير): كُتب عنوان ولا توجد صورة بارزة →
  // ذكّر المحرر بأن مكتبة الوسائط تعرض اقتراحات ذكية لهذا الخبر بدل رفع صورة جديدة
  const librarySuggestionToastShownRef = useRef(false);
  useEffect(() => {
    if (librarySuggestionToastShownRef.current || isOpinionAuthor) return;
    if (!title || title.trim().length < 20 || imageUrl) return;
    const timer = setTimeout(() => {
      if (librarySuggestionToastShownRef.current) return;
      librarySuggestionToastShownRef.current = true;
      toast({
        title: "💡 جرّب اقتراحات المكتبة",
        description: "مكتبة الوسائط تحتوي آلاف الصور — افتح «اقتراحات ذكية» لترى ما يناسب هذا الخبر قبل رفع صورة جديدة.",
        duration: 10000,
        action: (
          <ToastAction altText="فتح المكتبة" onClick={() => setShowMediaPicker(true)}>
            فتح المكتبة
          </ToastAction>
        ),
      });
    }, 4000);
    return () => clearTimeout(timer);
  }, [title, imageUrl, isOpinionAuthor, toast]);

  // Helper function to save uploaded images to media library (memoized to prevent duplicate uploads)
  const saveToMediaLibrary = useCallback(async (imageUrl: string): Promise<string | null> => {
    // If already saving this specific URL, return the existing promise
    const existingPromise = savingMediaMapRef.current.get(imageUrl);
    if (existingPromise) {
      console.log("[Media Library] Already saving this URL, returning existing promise");
      return existingPromise;
    }
    
    // Create new promise for this URL
    const savePromise = (async () => {
      try {
        const fileName = imageUrl.split('/').pop() || 'image.jpg';
        const mediaTitle = title || "صورة المقال";
        const description = (excerpt || content.substring(0, 100) || mediaTitle);
        
        const mediaFile = await apiRequest("/api/media/save-existing", {
          method: "POST",
          body: JSON.stringify({
            fileName,
            url: imageUrl,
            title: mediaTitle,
            description,
            category: "articles",
          }),
          headers: { "Content-Type": "application/json" },
        }) as MediaFile;
        
        console.log("[Media Library] Successfully saved image to library:", fileName, "ID:", mediaFile.id);
        return mediaFile.id;
      } catch (error) {
        console.error("Failed to save to media library:", error);
        // Don't show error to user - this is background operation
        return null;
      } finally {
        // Clear this URL's promise after completion
        savingMediaMapRef.current.delete(imageUrl);
      }
    })();
    
    // Store promise for potential concurrent callers of the same URL
    savingMediaMapRef.current.set(imageUrl, savePromise);
    return savePromise;
  }, [title, excerpt, content]);
  
  // Helper to fetch media ID from media library based on URL
  useEffect(() => {
    const fetchMediaIdForUrl = async (url: string, requestToken: number) => {
      try {
        const response = await apiRequest(`/api/media?url=${encodeURIComponent(url)}`, {
          method: "GET",
        }) as any;

        // GET /api/media returns an object { files, total, ... }, not an array.
        // The old code read response.length/response[0] (always undefined), so
        // it never matched and silently auto-saved a duplicate row on every edit.
        const matchedFiles = Array.isArray(response?.files) ? response.files : [];
        if (matchedFiles.length > 0) {
          const media = matchedFiles[0];
          
          // Only update state if this is still the current request
          if (imageRequestTokenRef.current === requestToken) {
            setHeroImageMediaId(media.id);
            console.log("[Media ID] Found media ID for URL:", media.id);
          } else {
            console.log("[Media ID] Discarding stale response - image changed");
          }
        } else {
          console.log("[Media ID] No media file found for URL, auto-saving to library...");
          // Auto-save image to media library if not found
          const mediaId = await saveToMediaLibrary(url);
          
          // Only update state if this is still the current request
          if (mediaId && imageRequestTokenRef.current === requestToken) {
            setHeroImageMediaId(mediaId);
            console.log("[Media ID] Auto-saved to library with ID:", mediaId);
          } else if (mediaId) {
            console.log("[Media ID] Discarding stale auto-save - image changed");
          } else {
            console.error("[Media ID] Failed to auto-save to library");
            
            // Only update state if this is still the current request
            if (imageRequestTokenRef.current === requestToken) {
              setHeroImageMediaId(null);
            }
          }
        }
      } catch (error) {
        console.error("[Media ID] Failed to fetch media ID:", error);
        
        // Only update state if this is still the current request
        if (imageRequestTokenRef.current === requestToken) {
          setHeroImageMediaId(null);
        }
      }
    };
    
    if (imageUrl && !heroImageMediaId && !isNewArticle) {
      // Increment token to invalidate any in-flight requests
      imageRequestTokenRef.current += 1;
      const currentToken = imageRequestTokenRef.current;
      
      fetchMediaIdForUrl(imageUrl, currentToken);
    }
  }, [imageUrl, heroImageMediaId, isNewArticle, saveToMediaLibrary]);

  const uploadFeaturedImageFile = async (file: File): Promise<boolean> => {
    setIsUploadingImage(true);
    setImageUploadProgress({ phase: "preparing", percent: 0 });

    try {
      type UploadedImage = {
        id: string;
        url: string;
        duplicateOf?: { title?: string | null } | null;
      };

      const uploadFile = async (uploadFileValue: File): Promise<UploadedImage> => {
        const formData = new FormData();
        formData.append("file", uploadFileValue);
        formData.append("purpose", "article-hero");
        formData.append("entityType", "article");
        return uploadNewsImage<UploadedImage>(formData, setImageUploadProgress);
      };

      const declaredFile = isAvifFile(file) && file.type.toLowerCase() !== "image/avif"
        ? new File([file], file.name, { type: "image/avif", lastModified: file.lastModified })
        : file;

      let uploaded: UploadedImage;
      let usedBrowserFallback = false;
      try {
        uploaded = await uploadFile(declaredFile);
      } catch (initialError) {
        if (!isAvifFile(declaredFile)) throw initialError;

        console.warn("[AVIF Upload] Server conversion failed; retrying in browser");
        let browserConvertedFile: File;
        try {
          browserConvertedFile = await transcodeAvifInBrowser(declaredFile);
        } catch (browserConversionError) {
          console.warn("[AVIF Upload] Browser conversion also failed:", browserConversionError);
          throw initialError;
        }

        uploaded = await uploadFile(browserConvertedFile);
        usedBrowserFallback = true;
      }

      setImageUrl(uploaded.url);
      setIsAiGeneratedImage(false);
      setHeroImageMediaId(uploaded.id);
      setHeroLocalFile({ file: declaredFile, url: uploaded.url });

      if (uploaded.duplicateOf) {
        toast({
          title: "⚠️ صورة مطابقة موجودة مسبقًا في المكتبة",
          description: `الصورة مرفوعة سابقًا${uploaded.duplicateOf.title ? ` («${uploaded.duplicateOf.title}»)` : ""} — يُفضّل مستقبلًا اختيارها من المكتبة أو من شريط الاقتراحات بدل إعادة الرفع.`,
          duration: 9000,
        });
      } else {
        toast({
          title: usedBrowserFallback ? "تم تحويل AVIF ورفعه بنجاح" : "تم الرفع بنجاح",
          description: usedBrowserFallback
            ? "حوّل المتصفح الصورة تلقائياً إلى WEBP قبل رفعها."
            : `الرابط: ${uploaded.url.substring(0, 50)}...`,
        });
      }
      return true;
    } catch (error) {
      console.error("Error uploading image:", error);
      toast({
        title: "خطأ",
        description: error instanceof Error && error.message
          ? error.message
          : "فشل رفع الصورة — الصيغ المدعومة: JPEG و PNG و WEBP (و HEIC من الآيفون)",
        variant: "destructive",
      });
      return false;
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleImageUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const hasSupportedImageExtension = /\.(jpe?g|png|webp|avif|heic|heif)$/i.test(file.name);
    if (!file.type.startsWith('image/') && !hasSupportedImageExtension) {
      toast({
        title: "خطأ",
        description: "الرجاء اختيار ملف صورة فقط",
        variant: "destructive",
      });
      return;
    }

    if (file.size > NEWS_IMAGE_MAX_BYTES) {
      toast({
        title: "خطأ",
        description: "حجم الصورة يجب أن يكون أقل من 10 ميجابايت",
        variant: "destructive",
      });
      return;
    }

    await uploadFeaturedImageFile(file);
  };

  // Handler for uploading infographic banner image (horizontal 16:9 for card displays)
  const handleInfographicBannerUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast({
        title: "خطأ",
        description: "الرجاء اختيار ملف صورة فقط",
        variant: "destructive",
      });
      return;
    }

    if (file.size > NEWS_IMAGE_MAX_BYTES) {
      toast({
        title: "خطأ",
        description: "حجم الصورة يجب أن يكون أقل من 10 ميجابايت",
        variant: "destructive",
      });
      return;
    }

    await uploadInfographicBannerFile(file);
  };

  // رفع صورة الواجهة (16:9) — من الجهاز أو من نافذة «اقتطاع من الإنفوجرافيك»
  const uploadInfographicBannerFile = async (file: File): Promise<boolean> => {
    setIsUploadingInfographicBanner(true);
    setBannerUploadProgress({ phase: "preparing", percent: 0 });

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("entityType", "article-infographic-banner");
      const uploaded = await uploadNewsImage<{ id: string; url: string }>(formData, setBannerUploadProgress);

      setInfographicBannerUrl(uploaded.url);
      setIsAiGeneratedInfographicBanner(false);

      toast({
        title: "تم رفع صورة الواجهة",
        description: "ستظهر في الرئيسية والبطاقات وعند المشاركة",
      });
      return true;
    } catch (error) {
      console.error("Error uploading infographic banner:", error);
      toast({
        title: "خطأ",
        description: "فشل رفع صورة الواجهة",
        variant: "destructive",
      });
      return false;
    } finally {
      setIsUploadingInfographicBanner(false);
    }
  };

  // Handler for AI-generating infographic banner image (horizontal 16:9 for card displays)
  const handleGenerateInfographicBanner = async () => {
    if (!title.trim()) {
      toast({
        title: "خطأ",
        description: "يجب إدخال عنوان المقال أولاً لتوليد البانر",
        variant: "destructive",
      });
      return;
    }

    setIsGeneratingInfographicBanner(true);

    try {
      // Extract clean text from content for context (remove HTML tags)
      const cleanContent = content 
        ? content.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().substring(0, 300)
        : '';
      
      // Build context-aware prompt using title and content
      const contextInfo = cleanContent 
        ? `\nموضوع المقال: ${cleanContent}...`
        : '';
      
      const bannerPrompt = `2.5D soft illustration, semi-3D smooth artistic banner for Arabic news infographic about: "${title}"${contextInfo}

Style: Soft 2.5D illustration with gentle shadows, smooth gradients, rounded shapes, pastel and vibrant colors, modern clean aesthetic, isometric elements, abstract visual metaphor representing the topic, professional news media quality, no text or letters, suitable as horizontal 16:9 thumbnail banner`;

      const response = await apiRequest<{ imageUrl: string; message?: string }>("/api/nano-banana/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: bannerPrompt,
          aspectRatio: "16:9",
          imageSize: "2K",
          enableThinking: true,
          negativePrompt: "people, faces, humans, portraits, photographs, realistic photos, text, letters, words, Arabic text, English text, watermarks, logos, flat design, harsh shadows, photorealistic",
        }),
      });

      if (response.imageUrl) {
        setInfographicBannerUrl(response.imageUrl);
        setIsAiGeneratedInfographicBanner(true);

        toast({
          title: "تم توليد البانر بنجاح",
          description: "تم توليد بانر الإنفوجرافيك بأسلوب 2.5D",
        });
      } else {
        throw new Error(response.message || "فشل توليد البانر");
      }
    } catch (error: any) {
      console.error("Error generating infographic banner:", error);
      toast({
        title: "خطأ في التوليد",
        description: error.message || "فشل توليد البانر بالذكاء الاصطناعي",
        variant: "destructive",
      });
    } finally {
      setIsGeneratingInfographicBanner(false);
    }
  };

  const [bannedWordBlock, setBannedWordBlock] = useState<BannedWordBlock | null>(null);
  // خبر محجوز لرئيس التحرير (كلمة محظورة): الإشعار يبقى عند فتح المسودة لاحقًا.
  const { data: publishHoldMap } = useQuery<Record<string, PublishHoldSummary> | null>({
    queryKey: [`/api/admin/publish-holds/status?ids=${id ?? ""}`],
    enabled: !isNewArticle && Boolean(id),
    staleTime: 30_000,
  });
  const openPublishHold = id ? publishHoldMap?.[id] : undefined;
  // «إحالة لرئيس التحرير» (12-10): حجز يدوي بلا كلمات، له شريطه الخاص لا إشعار الكلمة.
  const referralHold = openPublishHold?.kind === "referral" ? openPublishHold : undefined;
  const wordHold = openPublishHold && openPublishHold.kind !== "referral" ? openPublishHold : undefined;
  const canApproveHeld = Boolean(user && hasAnyPermission(user, BANNED_WORD_HOLD_PERMISSION));
  const referralPending = referralHold?.status === "pending";
  // الخادم يرفض النشر نفسه؛ هنا يصير زر «نشر» حفظًا للتعديلات حتى لا يصطدم المحرر بالرفض.
  const referralLocked = referralPending && !canApproveHeld;
  const [referDialogOpen, setReferDialogOpen] = useState(false);
  const [referSubmitting, setReferSubmitting] = useState(false);
  const [referWithdrawing, setReferWithdrawing] = useState(false);
  useEffect(() => {
    if (!wordHold) return;
    const openPublishHold = wordHold;
    setBannedWordBlock((current) => current ?? {
      message: bannedWordHoldMessage(openPublishHold.words.map((word) => ({ id: word, word, fields: [] }))),
      bannedWords: openPublishHold.words.map((word) => ({ id: word, word, fields: [] })),
      held: true,
      returned: openPublishHold.status === "returned",
      returnNote: openPublishHold.returnNote,
    });
  }, [wordHold]);
  const saveArticleMutation = useMutation({
    mutationFn: async ({
      publishNow,
      skipNavigate: _skipNavigate,
      skipToast: _skipToast,
      submitForReview,
    }: {
      publishNow: boolean;
      skipNavigate?: boolean;
      skipToast?: boolean;
      submitForReview?: boolean;
    }) => {
      // A server autosave may have just created this "new" article (or be creating it):
      // stop it and save onto that row, otherwise publishing leaves a twin draft behind.
      const settled = await serverAutosave.pauseForManualSave();
      const draftFromAutosave = isNewArticle ? settled.created : null;
      const targetArticleId = draftFromAutosave?.id ?? id;
      // An autosave PATCH that finished while we waited moved updatedAt; this closure's
      // articleUpdatedAt predates it and would 409.
      const expectedVersion = settled.settledVersion
        ?? (draftFromAutosave ? (draftFromAutosave.updatedAt ?? null) : articleUpdatedAt);

      console.log('[Save Article] Starting save...', {
        isNewArticle,
        draftFromAutosave: draftFromAutosave?.id ?? null,
        publishNow,
        title,
        slug,
        content: content?.substring(0, 50)
      });
      
      console.log('[Save Article] Current reporterId state:', {
        reporterId,
        reporterIdType: typeof reporterId,
        reporterIdIsNull: reporterId === null,
        reporterIdValue: JSON.stringify(reporterId)
      });

      // Use reporterId as is - no UUID validation needed since system uses various ID formats (nanoid, UUID, etc.)
      const validReporterId = reporterId || null;
      
      console.log('[Save Article] After validation:', {
        validReporterId,
        willSendAsNull: validReporterId === null
      });
      
      const albumSource = Array.isArray(albumImages) ? albumImages : [];
      const safeAlbumImages = albumSource.filter(url => typeof url === 'string' && url.trim().length > 0);
      const normalizedVideoUrl = typeof videoUrl === "string" ? videoUrl.trim() : "";
      let normalizedVideoThumbnailUrl = typeof videoThumbnailUrl === "string" ? videoThumbnailUrl.trim() : "";
      
      if (isVideoTemplate && normalizedVideoUrl && !normalizedVideoThumbnailUrl) {
        const ytMatch = normalizedVideoUrl.match(/(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/|youtube\.com\/shorts\/)([^"&?\/\s]{11})/i);
        if (ytMatch && ytMatch[1]) {
          normalizedVideoThumbnailUrl = `https://img.youtube.com/vi/${ytMatch[1]}/maxresdefault.jpg`;
        } else {
          const dmMatch = normalizedVideoUrl.match(/(?:dailymotion\.com\/video\/|dai\.ly\/|dailymotion\.com\/embed\/video\/)([^_\n?#\/]+)/i);
          if (dmMatch && dmMatch[1]) {
            normalizedVideoThumbnailUrl = `https://www.dailymotion.com/thumbnail/video/${dmMatch[1]}`;
          }
        }
      }

      const effectiveImageUrl = imageUrl?.trim() || (isVideoTemplate ? normalizedVideoThumbnailUrl : "") || "";
      const effectiveSlug = slug?.trim() || generateSlug(title) || `opinion-${Date.now()}`;
      console.log('[Save Article] Album images count:', safeAlbumImages.length, 'original:', albumImages?.length);
      
      const articleData: any = {
        title,
        slug: isOpinionAuthor ? effectiveSlug : slug,
        content,
        excerpt,
        categoryId: categoryId || null,
        imageUrl: effectiveImageUrl,
        isAiGeneratedImage: isAiGeneratedImage,
        thumbnailUrl: thumbnailUrl || "",
        thumbnailManuallyDeleted: thumbnailManuallyDeleted,
        albumImages: safeAlbumImages,
        imageFocalPoint: imageFocalPoint || null,
        articleType,
        publishType: isOpinionAuthor ? "instant" : publishType,
        scheduledAt: !isOpinionAuthor && publishType === "scheduled" && scheduledAt ? new Date(scheduledAt).toISOString() : null,
        hideFromHomepage,
        isVideoTemplate,
        videoUrl: isVideoTemplate && normalizedVideoUrl ? normalizedVideoUrl : null,
        videoThumbnailUrl: isVideoTemplate && normalizedVideoThumbnailUrl ? normalizedVideoThumbnailUrl : null,
        // مادة مجدولة/منشورة: زر الحفظ يحفظ التعديلات على الحالة نفسها — إرسال
        // "draft" حرفيًا كان يُسقط الجدولة بصمت والكرون لا يلتقط المادة بعدها
        // (حادثة 2026-08-08). الخادم يتجاهل الهبوط الضمني من جهته أيضًا.
        status: isOpinionAuthor
          ? "draft"
          : publishNow
            ? (publishType === "scheduled" ? "scheduled" : "published")
            : (!isNewArticle && (status === "scheduled" || status === "published" || status === BOT_DRAFT_READY_STATUS))
              ? status
              : "draft",
        ...(submitForReview ? { submitForReview: true } : {}),
        seo: {
          metaTitle: metaTitle ? metaTitle.substring(0, 70) : (title ? title.substring(0, 70) : ""),
          metaDescription: metaDescription ? metaDescription.substring(0, 160) : (excerpt ? excerpt.substring(0, 160) : ""),
          keywords: keywords,
        },
      };

      // Add weekly photos data for weekly_photos article type
      // Filter out empty photos (photos without imageUrl) before sending
      if (articleType === "weekly_photos") {
        const filteredPhotos = weeklyPhotosData.photos.filter(
          (photo) => photo.imageUrl && photo.imageUrl.trim() !== ""
        );
        if (filteredPhotos.length > 0) {
          articleData.weeklyPhotosData = { photos: filteredPhotos };
        }
      }
      
      // Add data infographic fields for infographic articles
      if (articleType === "infographic") {
        articleData.infographicType = infographicType;
        if (infographicType === "data" && infographicData) {
          articleData.infographicData = infographicData;
        }
        // Add infographic banner fields
        articleData.infographicBannerUrl = infographicBannerUrl || null;
        articleData.isAiGeneratedInfographicBanner = isAiGeneratedInfographicBanner;
      }
      
      // زر واتساب: يُحفظ في jsonb + يجب أن يكون مضمّناً داخل content HTML
      if (whatsappCta?.enabled && whatsappCta.phone) {
        const digits = normalizeWhatsAppPhone(whatsappCta.phone);
        if (digits) {
          const placement = whatsappCta.placement === "inline" ? "inline" : "end";
          // إن اختار «نهاية النص» نزامن الكتلة داخل المحرر قبل قراءة HTML
          if (placement === "end" && editorInstance) {
            editorInstance.commands.setWhatsAppCtaAtEnd({
              phone: digits,
              phrase: (whatsappCta.phrase || "تواصل معنا عبر واتساب").trim().slice(0, 120),
              message: whatsappCta.message?.trim() || undefined,
            });
            const html = editorInstance.getHTML();
            articleData.content = html;
            setContent(html);
          }
          articleData.whatsappCta = {
            enabled: true,
            phone: digits,
            phrase: (whatsappCta.phrase || "تواصل معنا عبر واتساب").trim().slice(0, 120),
            message: whatsappCta.message?.trim()
              ? whatsappCta.message.trim().slice(0, 500)
              : undefined,
            placement,
          };
        } else {
          articleData.whatsappCta = null;
        }
      } else {
        if (editorInstance) {
          editorInstance.commands.clearWhatsAppCta();
          const html = editorInstance.getHTML();
          articleData.content = html;
          setContent(html);
        }
        articleData.whatsappCta = null;
      }

      articleData.riskLabel = riskLabel || null;
      if (!isNewArticle && status === "published") {
        articleData.updateReason = updateReason.trim() || null;
      }

      // Add fields specific to news articles (not for opinion)
      if (articleType !== "opinion") {
        articleData.subtitle = subtitle;
        articleData.newsletterSubtitle = newsletterSubtitle;
        articleData.newsletterExcerpt = newsletterExcerpt;
        articleData.reporterId = validReporterId;
        if (publisherChoices && onBehalfPublisherId !== undefined) {
          articleData[ON_BEHALF_PUBLISHER_FIELD] = onBehalfPublisherId;
        }
        articleData.newsType = newsType;
        const featuredForSave = featuredFieldForSave({
          isNewArticle,
          touchedByEditor: featuredTouchedRef.current,
          value: isFeatured,
        });
        if (featuredForSave !== undefined) articleData.isFeatured = featuredForSave;
        articleData.isReading = isReading;
      } else {
        // Opinion articles always use regular newsType
        articleData.newsType = "regular";
        articleData.isFeatured = false;
        articleData.isReading = isReading;
        // Add opinionAuthorId for opinion articles
        if (!isOpinionAuthor && opinionAuthorId) {
          articleData.opinionAuthorId = opinionAuthorId;
        }
      }

      // For new articles, set publishedAt based on publish settings
      if (isNewArticle) {
        // Check for admin backdating first
        if (customPublishedAt && publishNow) {
          articleData.publishedAt = new Date(customPublishedAt).toISOString();
        } else if (publishNow && publishType === "instant") {
          articleData.publishedAt = new Date().toISOString();
        } else if (publishNow && publishType === "scheduled" && scheduledAt) {
          articleData.publishedAt = new Date(scheduledAt).toISOString();
        }
      } else {
        // For updates, check for admin backdating
        if (customPublishedAt) {
          articleData.publishedAt = new Date(customPublishedAt).toISOString();
          articleData.republish = false; // Don't republish when backdating
        } else {
          // Include republish flag - Backend will handle publishedAt based on this flag
          articleData.republish = republish;
        }
      }

      console.log('[Save Article] Article data prepared:', articleData);
      console.log('[Save Article] Detailed SEO data:', {
        metaTitle: articleData.seo.metaTitle,
        metaTitleLength: articleData.seo.metaTitle?.length,
        metaDescription: articleData.seo.metaDescription,
        metaDescLength: articleData.seo.metaDescription?.length,
        imageUrl: articleData.imageUrl,
        imageUrlType: typeof articleData.imageUrl,
        reporterId: articleData.reporterId,
        reporterIdType: typeof articleData.reporterId,
      });

      if (isNewArticle && !draftFromAutosave) {
        console.log('[Save Article] Creating NEW article via POST /api/admin/articles');
        const result = await apiRequest("/api/admin/articles", {
          method: "POST",
          body: JSON.stringify(articleData),
        });
        console.log('[Save Article] POST result:', result);
        return result;
      } else {
        console.log('[Save Article] Updating EXISTING article via PATCH /api/admin/articles/' + targetArticleId);
        const result = await apiRequest(`/api/admin/articles/${targetArticleId}`, {
          method: "PATCH",
          body: JSON.stringify({ ...articleData, expectedUpdatedAt: expectedVersion }),
        });
        console.log('[Save Article] PATCH result:', result);
        return result;
      }
    },
    onSuccess: async (data, variables) => {
      // الحفظ اليدوي نجح: لا «تغييرات غير محفوظة» ولا سؤال عند الخروج.
      markAllFieldsSaved();
      // حُفظ مسودة بانتظار رئيس التحرير بدل النشر (كلمة محظورة).
      const publishHold = data?.publishHold as { message?: string; bannedWords?: BannedWordMatch[] } | undefined;
      setBannedWordBlock(publishHold && Array.isArray(publishHold.bannedWords)
        ? { message: publishHold.message ?? "", bannedWords: publishHold.bannedWords, held: true }
        : null);
      // Get the article ID (from response for new articles, or from params for existing)
      const savedArticleId = data?.id || id;

      if (data?.updatedAt) {
        setArticleUpdatedAt(
          typeof data.updatedAt === "string" ? data.updatedAt : new Date(data.updatedAt).toISOString(),
        );
      }

      // تذكير فقاعي بعد النشر: الصورة البارزة بلا نص بديل → اعرض زر التوليد الذكي
      // (غير مُعطِّل للنشر — الخبر منشور فعلًا، وهذا تحسين لاحق بضغطة واحدة)
      if (variables?.publishNow && imageUrl && !publishHold) {
        const heroAsset = (Array.isArray(mediaAssets) ? mediaAssets : []).find((a: any) => a?.displayOrder === 0);
        if (!heroAsset?.altText) {
          toast({
            title: "الصورة البارزة بلا نص بديل",
            description: "الخبر منشور، ويُنصح بتوليد الوصف الذكي للصورة لتحسين الوصول ونتائج البحث.",
            duration: 10000,
            action: (
              <ToastAction altText="توليد الوصف الذكي" onClick={() => { void handleGenerateHeroCaption(); }}>
                توليد الوصف
              </ToastAction>
            ),
          });
        }
      }

      // Create poll if enabled
      if (savedArticleId && pollData && pollData.enabled && pollData.question && pollData.options.filter(o => o.trim()).length >= 2) {
        try {
          const csrfToken = getCsrfToken();
          const pollRes = await fetch(apiUrl("/api/polls"), {
            method: "POST",
            headers: { 
              "Content-Type": "application/json",
              ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
            },
            credentials: "include",
            body: JSON.stringify({
              articleId: savedArticleId,
              question: pollData.question,
              options: pollData.options.filter(o => o.trim()),
            }),
          });
          if (!pollRes.ok) {
            console.error("Poll creation failed:", await pollRes.text());
          } else {
            console.log("Poll created successfully");
          }
        } catch (err) {
          console.error("Error creating poll:", err);
        }
      }
      
      // Invalidate all article-related queries to ensure fresh data
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/articles"] });
      queryClient.invalidateQueries({ queryKey: ["/api/articles"] });
      queryClient.invalidateQueries({ queryKey: ["/api/homepage-lite"] });
      if (isOpinionAuthor) {
        queryClient.invalidateQueries({ queryKey: ["/api/opinion-author/schedule"] });
        queryClient.invalidateQueries({ queryKey: ["/api/opinion-author/workspace"] });
        queryClient.invalidateQueries({ queryKey: ["/api/opinion-author/analytics"] });
        queryClient.invalidateQueries({ queryKey: ["/api/opinion-author/articles"] });
      }
      
      // If updating existing article, also invalidate its specific query
      if (!isNewArticle && id) {
        queryClient.invalidateQueries({ queryKey: ["/api/admin/articles", id] });
        queryClient.invalidateQueries({ queryKey: ["/api/admin/articles", id, "publish-first"] });
      }
      
      // Determine the correct success message
      const isUpdate = !isNewArticle && status === "published";
      const isScheduled = !isOpinionAuthor && variables.publishNow && publishType === "scheduled";
      const scheduledLabel = isScheduled && scheduledAt
        ? new Date(scheduledAt).toLocaleString("ar-SA-u-ca-gregory-nu-latn", {
            timeZone: displayTimeZone(),
            dateStyle: "medium",
            timeStyle: "short",
          })
        : "";
      const successTitle = isScheduled
        ? "تمت الجدولة بنجاح"
        : variables.publishNow && !isOpinionAuthor
          ? (isUpdate ? "تم التحديث بنجاح" : "تم النشر بنجاح")
          : "تم الحفظ بنجاح";
      const successDescription = isScheduled
        ? (scheduledLabel ? `تمت جدولة المقال للنشر في ${scheduledLabel}` : "تمت جدولة المقال للنشر")
        : variables.publishNow && !isOpinionAuthor
          ? (isUpdate ? "تم تحديث الخبر بنجاح" : "تم نشر المقال بنجاح")
          : "تم حفظ المقال كمسودة";
      
      if (publishHold) {
        queryClient.invalidateQueries({ queryKey: [`/api/admin/publish-holds/status?ids=${savedArticleId}`] });
        toast({ title: "الخبر موقوف عند رئيس التحرير", description: "محفوظ كما هو. لا تحذفه، وسيصلك قراره." });
        // يبقى المحرر مفتوحًا على الخبر ليرى الرسالة ويعدّل إن شاء.
        if (isNewArticle && savedArticleId) navigate(`/dashboard/articles/${savedArticleId}/edit`, { replace: true });
        return;
      }
      if (!variables.skipToast) {
        toast({
          title: successTitle,
          description: successDescription,
        });
      }
      if (!variables.skipNavigate) {
        // فورًا لا بعد مهلة: بقاء المحرر مفتوحًا على «خبر جديد» كان يجعل «نشر» بعد
        // «حفظ كمسودة» ينشئ خبرًا ثانيًا. المسودة المحلية تُمسح هنا لأن المغادرة تسبق الـeffect.
        clearDraftFromLocalStorage();
        navigate(isOpinionAuthor ? "/dashboard/opinion-author" : "/dashboard/articles");
      }
    },
    onError: (error: Error) => {
      serverAutosave.resumeAfterManualSave();
      console.error('[Save Article] Error:', error.message, error);
      const banned = error as Error & { code?: string; bannedWords?: BannedWordBlock["bannedWords"] };
      if (banned.code === "BANNED_WORD" && Array.isArray(banned.bannedWords)) {
        setBannedWordBlock({ message: banned.message, bannedWords: banned.bannedWords });
        return;
      }
      if (banned.code === REFERRED_TO_CHIEF_CODE) {
        toast({ title: "الخبر محال لرئيس التحرير", description: banned.message });
        return;
      }
      toast({
        title: "خطأ",
        description: error.message || "فشل في حفظ المقال",
        variant: "destructive",
      });
    },
  });

  // Clear draft after successful save to server
  useEffect(() => {
    if (saveArticleMutation.isSuccess) {
      clearDraftFromLocalStorage();
    }
  }, [saveArticleMutation.isSuccess, clearDraftFromLocalStorage]);

  // ===== AI tools =====
  // Extracted to hooks/useArticleAiTools.ts (refactor: article-editor-split)
  const {
    generateSummaryMutation,
    proofreadTitleMutation,
    proofreadMutation,
    generateTitlesMutation,
    autoClassifyMutation,
    generateSeoMutation,
    generateAllInOneMutation,
    editAndGenerateMutation,
    editStream,
    setEditStreamOpen,
    analyzeSEOMutation,
    generateSocialCardsMutation,
    generateSmartContentMutation,
  } = useArticleAiTools({
    id,
    isNewArticle,
    categories,
    title,
    subtitle,
    content,
    excerpt,
    categoryId,
    keywords,
    metaTitle,
    metaDescription,
    newsletterSubtitle,
    newsletterExcerpt,
    imageUrl,
    thumbnailUrl,
    status,
    generatedSocialCards,
    setTitle,
    setSubtitle,
    setSlug,
    setContent,
    setExcerpt,
    setCategoryId,
    setKeywords,
    setMetaTitle,
    setMetaDescription,
    setNewsletterSubtitle,
    setNewsletterExcerpt,
    setTitleProofreadResult,
    setShowTitleProofreadDialog,
    setProofreadIssues,
    setShowProofreadDialog,
    setIsClassifying,
    setIsAnalyzingSEO,
    setIsGeneratingSocialCards,
    setGeneratedSocialCards,
  });

  const handleTitleChange = (value: string) => {
    console.log('[handleTitleChange] Called with:', value);
    console.log('[handleTitleChange] isNewArticle:', isNewArticle);
    
    setTitle(value);
    
    // Always auto-generate slug for new articles as user types
    if (isNewArticle) {
      const generatedSlug = generateSlug(value);
      console.log('[Slug Generation] Title:', value, '-> Slug:', generatedSlug);
      setSlug(generatedSlug);
    } else {
      console.log('[Slug Generation] SKIPPED - not a new article');
    }
    
    if (!metaTitle) {
      setMetaTitle(value);
    }
  };

  const handleGenerateSummary = async () => {
    if (!content || typeof content !== 'string' || !content.trim()) return;
    generateSummaryMutation.mutate();
  };

  const handleGenerateTitle = async () => {
    if (!content || typeof content !== 'string' || !content.trim()) return;
    generateTitlesMutation.mutate();
  };

  const handleApplyInfographicSuggestions = (suggestions: any) => {
    // Apply title and subtitle
    if (suggestions.title) {
      setTitle(suggestions.title);
    }
    
    if (suggestions.subtitle) {
      setSubtitle(suggestions.subtitle);
    }
    
    // Apply keywords
    if (suggestions.keywords && Array.isArray(suggestions.keywords)) {
      setKeywords(suggestions.keywords);
    }
    
    // Apply description or bullet points to content or excerpt
    if (suggestions.description) {
      // If content is empty, set it, otherwise append to excerpt
      if (!content || content.trim() === '') {
        setContent(suggestions.description);
      } else {
        setExcerpt(suggestions.description);
      }
    }
  };

  const handleGenerateSmartContent = async () => {
    if (!content || typeof content !== 'string' || !content.trim()) {
      toast({
        title: "تنبيه",
        description: "يجب كتابة محتوى الخبر أولاً",
        variant: "destructive",
      });
      return;
    }
    generateSmartContentMutation.mutate();
  };

  const handleGenerateAllInOne = () => {
    // Only require content (title will be generated!)
    if (!content) {
      toast({
        title: "تنبيه",
        description: "يجب كتابة المحتوى أولاً",
        variant: "destructive",
      });
      return;
    }
    
    if (visibleTextLength(content) < GENERATE_MIN_CHARS) {
      toast({
        title: "تنبيه",
        description: "المحتوى يجب أن يكون 100 حرف على الأقل",
        variant: "destructive",
      });
      return;
    }
    
    generateAllInOneMutation.mutate();
  };

  const handleSave = async (
    publishNow = false,
    options?: { skipNavigate?: boolean; skipToast?: boolean; submitForReview?: boolean },
  ): Promise<{ ok: true; articleId: string; agencyMessage?: string } | { ok: false }> => {
    console.log('[handleSave] Called with publishNow:', publishNow, 'albumImages:', albumImages?.length, 'isSaving:', isSaving, 'isLockedByOther:', isLockedByOther);

    if (isSaving) {
      console.warn('[handleSave] Already saving, ignoring click');
      return { ok: false };
    }

    const missingFields = [];

    if (!title || typeof title !== 'string' || !title.trim()) {
      missingFields.push("العنوان الرئيسي");
    }
    if (!isOpinionAuthor && (!slug || typeof slug !== 'string' || !slug.trim())) {
      missingFields.push("رابط المقال (Slug)");
    }
    if (!content || typeof content !== 'string' || !content.trim()) {
      missingFields.push("محتوى المقال");
    }
    if (!isOpinionAuthor && !categoryId) {
      missingFields.push("التصنيف");
    }

    if (missingFields.length > 0) {
      console.log('[handleSave] Missing fields:', missingFields);
      toast({
        title: "حقول مطلوبة",
        description: `الرجاء ملء: ${missingFields.join(" - ")}`,
        variant: "destructive",
      });
      return { ok: false };
    }

    // من ١ أغسطس: مراسل/كاتب رأي بلا ترخيص ساري لا يرسل ولا ينشر
    if ((publishNow || options?.submitForReview) && ownSubmissionBlocked) {
      toast({
        title: "الترخيص المهني مطلوب",
        description: MEDIA_LICENSE_REQUIRED_MESSAGE,
        variant: "destructive",
      });
      return { ok: false };
    }

    // حاجز الحقوق (غير مانع): عند النشر بصورة بارزة بلا حقوق موثّقة، افتح
    // نموذج التوثيق السريع. فحص best-effort — أي فشل فيه لا يعطّل النشر.
    if (HERO_RIGHTS_GATE_ENABLED && publishNow && !isOpinionAuthor && imageUrl && heroImageMediaId && !rightsGateBypassRef.current) {
      try {
        const gov = (await apiRequest(`/api/media/${heroImageMediaId}/governance`, {
          method: "GET",
        })) as { rightsVerified?: boolean; creditText?: string | null } | null;
        if (gov && !gov.rightsVerified && !gov.creditText) {
          setRightsGateMediaId(heroImageMediaId);
          return { ok: false };
        }
      } catch (error) {
        console.warn('[handleSave] rights check failed (non-blocking):', error);
      }
    }
    rightsGateBypassRef.current = false;

    let savedArticleIdForReview: string | null = null;
    try {
      console.log('[handleSave] Calling saveArticleMutation.mutateAsync');
      const agencySubmit = Boolean(options?.submitForReview && agencyNeedsReview);
      const saved = await saveArticleMutation.mutateAsync({
        publishNow,
        skipNavigate: options?.skipNavigate,
        skipToast: options?.skipToast,
        // وكالة «بموافقة»: حفظ مسودة عادي، ثم الإرسال لطابور الوكالات أدناه.
        submitForReview: agencySubmit ? undefined : options?.submitForReview,
      });
      const articleId = saved?.id || id;
      if (!articleId) return { ok: false };
      savedArticleIdForReview = articleId;
      if (agencySubmit) {
        const result = await apiRequest<{ message: string; published: boolean }>(
          `/api/publisher/portal/articles/${articleId}/submit`,
          { method: "POST", headers: { "Content-Type": "application/json" } },
        );
        queryClient.invalidateQueries({ queryKey: ["/api/publisher/portal/articles"] });
        queryClient.invalidateQueries({ queryKey: ["/api/publisher/portal/overview"] });
        return { ok: true, articleId, agencyMessage: result?.message };
      }
      if (options?.submitForReview && savedArticleIdForReview) {
        // Some deployed server versions save the new row successfully but
        // ignore submitForReview on the create request. Never show a success
        // toast based on an optimistic client state: confirm the persisted
        // review status, with the dedicated submit endpoint as a safe fallback.
        const confirmed = saved?.reviewStatus === "pending_review"
          ? saved
          : await apiRequest(`/api/my/articles/${articleId}/submit-review`, { method: "POST" });

        if (confirmed?.reviewStatus !== "pending_review") {
          throw new Error("لم يؤكد الخادم استلام المقال للمراجعة");
        }

        setReviewStatus("pending_review");
        if (confirmed?.updatedAt) {
          setArticleUpdatedAt(
            typeof confirmed.updatedAt === "string" ? confirmed.updatedAt : new Date(confirmed.updatedAt).toISOString(),
          );
        }
        markArticleSubmittedInAnalyticsCache(queryClient, {
          id: articleId,
          reviewStatus: "pending_review",
          status: confirmed?.status ?? saved?.status,
          updatedAt: confirmed?.updatedAt ?? saved?.updatedAt,
        });
        invalidateContributorAnalytics(queryClient);
      }
      return { ok: true, articleId };
    } catch (err) {
      serverAutosave.resumeAfterManualSave();
      console.error('[handleSave] Save failed:', err);
      if (options?.submitForReview && savedArticleIdForReview) {
        toast({
          title: "لم يتم الإرسال",
          description: err instanceof Error ? err.message : "تعذر تأكيد وصول المقال إلى فريق التحرير",
          variant: "destructive",
        });
      }
      return { ok: false };
    }
  };

  const revertReadyToDraft = async () => {
    if (!id || status !== BOT_DRAFT_READY_STATUS) return;
    try {
      await apiRequest(`/api/admin/articles/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "draft" }),
      });
      setStatus("draft");
      queryClient.invalidateQueries({ queryKey: ["/api/admin/articles"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/articles/metrics"] });
      toast({
        title: "أُعيدت مسودة",
        description: "عادت المادة إلى المسودات ويمكن للبوت تعديلها من جديد",
      });
    } catch (error) {
      toast({
        title: "تعذر الإرجاع",
        description: error instanceof Error ? error.message : "لم تُرجع المادة إلى المسودة",
        variant: "destructive",
      });
    }
  };

  const navigateAfterContributorSubmit = () => {
    setTimeout(() => {
      navigate(isOpinionAuthor ? "/dashboard/opinion-author" : "/dashboard/articles");
    }, 600);
  };

  /** Save + submit-for-review in one PATCH (no race with a follow-up POST). */
  const handleSaveAndSubmitForReview = async () => {
    justSubmittedOpinionRef.current = true;
    const saveResult = await handleSave(false, {
      skipNavigate: true,
      skipToast: true,
      submitForReview: true,
    });
    if (!saveResult.ok) {
      justSubmittedOpinionRef.current = false;
      return;
    }

    if (agencyNeedsReview) {
      toast({
        title: "أُرسل الخبر للمراجعة",
        description: saveResult.agencyMessage || "وصل الخبر إلى فريق سبق، ويُنشر بعد اعتماده",
      });
      setTimeout(() => navigate("/dashboard/publisher/articles"), 600);
      return;
    }

    const isOpinionSubmission = isOpinionAuthor || articleType === "opinion";
    toast({
      title: isOpinionSubmission ? "تم إرسال المقالة لهيئة التحرير" : "تم إرسال الخبر لهيئة التحرير",
      description: isOpinionSubmission
        ? "وصلت مقالتك إلى هيئة التحرير، وهي الآن بانتظار المراجعة وتحديد موعد الجدولة"
        : "وصل الخبر إلى هيئة التحرير، وهو الآن بانتظار المراجعة والنشر",
    });
    navigateAfterContributorSubmit();
  };

  // «حفظ دون إرسال» لكاتب الرأي: المسودة لا تصل للتحرير، فنقول ذلك صراحة بدل «تم الحفظ بنجاح».
  const [unsentDraftState, setUnsentDraftState] = useState<WriterUnsentDraftState | null>(null);
  const writerDraftIsUnsent =
    isOpinionAuthor &&
    (isNewArticle || status === "draft") &&
    reviewStatus !== "pending_review" &&
    reviewStatus !== "approved";
  const handleWriterSaveDraft = async () => {
    if (!writerDraftIsUnsent) {
      void handleSave(false);
      return;
    }
    const result = await handleSave(false, { skipNavigate: true, skipToast: true });
    if (!result.ok) return;
    setAutoSaveStatus("saved");
    setLastAutoSaveTime(new Date());
    if (isNewArticle && result.articleId) {
      // مثل الحفظ التلقائي: ثبّت رقم المقال في الرابط كي يعدّل الإرسال الصف نفسه.
      createdDraftIdRef.current = result.articleId;
      navigate(`/dashboard/articles/${result.articleId}/edit`, { replace: true, state: { keepScroll: true } });
    }
    const active = writerOwnSchedule?.activeArticle;
    setUnsentDraftState(
      active && active.id !== result.articleId ? { kind: "busy", activeTitle: active.title } : { kind: "unsent" },
    );
  };

  // «إرسال للمراجعة» من شريط «مسودة لم تُرسل» في لوحة الكاتب يفتح المحرر بـ ?send=1،
  // فيمر الإرسال بالمسار نفسه (اختيار اليوم، الترخيص، المقال الجاري) بعد تحميل المقال.
  const sendOnOpenRef = useRef(queryParams.get("send") === "1");
  useEffect(() => {
    if (!sendOnOpenRef.current || !isOpinionAuthor || !id) return;
    if (!article || article.id !== id || !title.trim() || !content.trim() || !writerOwnSchedule) return;
    sendOnOpenRef.current = false;
    navigate(`/dashboard/articles/${id}/edit`, { replace: true, state: { keepScroll: true } });
    if (writerDraftIsUnsent) handleSubmitForReviewGated();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpinionAuthor, id, article, title, content, writerOwnSchedule, writerDraftIsUnsent]);

  const handleAddLink = (suggestion: { text: string; position: number; length: number }, url: string) => {
    if (!editorInstance) {
      toast({
        title: "خطأ",
        description: "المحرر غير جاهز. الرجاء المحاولة مرة أخرى",
        variant: "destructive",
      });
      return;
    }

    // البحث عن النص في المحرر باستخدام regex للدقة
    const searchText = suggestion.text.trim();
    
    // استخدام findChildren للبحث في عقد المحرر
    let found = false;
    const { state } = editorInstance;
    
    state.doc.descendants((node, pos) => {
      if (found) return false; // توقف بعد إيجاد أول مطابقة
      
      if (node.isText && node.text) {
        // البحث عن النص في هذه العقدة
        const textContent = node.text;
        const index = textContent.indexOf(searchText);
        
        if (index !== -1) {
          // وجدنا النص! احسب الموقع الدقيق في المحرر
          const from = pos + index;
          const to = from + searchText.length;
          
          // تطبيق الرابط
          editorInstance
            .chain()
            .focus()
            .setTextSelection({ from, to })
            .setLink({ href: url })
            .run();
          
          found = true;
          
          toast({
            title: "تم إضافة الرابط بنجاح",
            description: `تم ربط "${searchText}" بالرابط المقترح`,
          });
          
          return false; // توقف عن البحث
        }
      }
      return true; // استمر في البحث
    });
    
    if (!found) {
      // إذا لم نجد النص، جرب البحث بطريقة أخرى
      const editorText = state.doc.textContent;
      const index = editorText.indexOf(searchText);
      
      if (index !== -1) {
        // حاول حساب الموقع بناءً على النص الكامل
        // هذه طريقة احتياطية قد لا تكون دقيقة 100%
        let charCount = 0;
        let targetFrom = -1;
        
        state.doc.descendants((node, pos) => {
          if (targetFrom !== -1) return false;
          
          if (node.isText && node.text) {
            const nodeLength = node.text.length;
            if (charCount + nodeLength > index) {
              // النص يبدأ في هذه العقدة
              const localIndex = index - charCount;
              targetFrom = pos + localIndex;
              return false;
            }
            charCount += nodeLength;
          }
          return true;
        });
        
        if (targetFrom !== -1) {
          const targetTo = targetFrom + searchText.length;
          
          editorInstance
            .chain()
            .focus()
            .setTextSelection({ from: targetFrom, to: targetTo })
            .setLink({ href: url })
            .run();
          
          toast({
            title: "تم إضافة الرابط بنجاح",
            description: `تم ربط "${searchText}" بالرابط المقترح`,
          });
        } else {
          toast({
            title: "لم يتم العثور على النص",
            description: `النص "${searchText}" غير موجود في المحتوى الحالي`,
            variant: "destructive",
          });
        }
      } else {
        toast({
          title: "لم يتم العثور على النص",
          description: `النص "${searchText}" غير موجود في المحتوى الحالي`,
          variant: "destructive",
        });
      }
    }
  };

  // Create media asset caption
  const createCaptionMutation = useMutation({
    mutationFn: async (data: any) => {
      return apiRequest(`/api/articles/${article?.id}/media-assets`, {
        method: "POST",
        body: JSON.stringify(data),
        headers: { "Content-Type": "application/json" },
      });
    },
    onSuccess: () => {
      toast({ title: "تم إضافة التعريف بنجاح" });
      refetchMediaAssets();
    },
    onError: () => {
      toast({ title: "فشل في إضافة التعريف", variant: "destructive" });
    },
  });

  // Update media asset caption
  const updateCaptionMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: any }) => {
      return apiRequest(`/api/media-assets/${id}`, {
        method: "PATCH",
        body: JSON.stringify(data),
        headers: { "Content-Type": "application/json" },
      });
    },
    onSuccess: () => {
      toast({ title: "تم تحديث التعريف بنجاح" });
      refetchMediaAssets();
    },
    onError: () => {
      toast({ title: "فشل في تحديث التعريف", variant: "destructive" });
    },
  });

  // Delete media asset caption
  const deleteCaptionMutation = useMutation({
    mutationFn: async (id: string) => {
      return apiRequest(`/api/media-assets/${id}`, {
        method: "DELETE",
      });
    },
    onSuccess: () => {
      toast({ title: "تم حذف التعريف بنجاح" });
      refetchMediaAssets();
    },
    onError: () => {
      toast({ title: "فشل في حذف التعريف", variant: "destructive" });
    },
  });

  // "وصف وتعليق ذكي": one-click AI alt text + caption for the hero image, saved
  // straight into the hero media asset (displayOrder 0). Requires a saved
  // article (article_media_assets needs an articleId) — the button is disabled
  // with a "متاح بعد حفظ الخبر" hint until then.
  const [generatingCaption, setGeneratingCaption] = useState(false);
  const handleGenerateHeroCaption = async () => {
    if (!imageUrl || !article?.id) return;
    setGeneratingCaption(true);
    try {
      const r = (await apiRequest("/api/media/analyze", {
        method: "POST",
        body: JSON.stringify({ imageUrl, articleTitle: title, articleContent: content }),
        headers: { "Content-Type": "application/json" },
      })) as {
        altText: string;
        caption: string;
        keywords: string[];
        relevanceScore: number | null;
        qualityScore: number | null;
        hasSensitiveContent: boolean;
      };
      const data = {
        mediaFileId: heroImageMediaId || null,
        locale: "ar",
        altText: r.altText || null,
        captionPlain: r.caption || null,
        keywordTags: r.keywords?.length ? r.keywords : null,
        displayOrder: 0,
      };
      const existing = mediaAssets.find((a: any) => a.displayOrder === 0);
      if (existing?.id) {
        updateCaptionMutation.mutate({ id: existing.id, data });
      } else {
        createCaptionMutation.mutate(data);
      }
      const bits: string[] = [];
      if (r.relevanceScore != null) bits.push(`ملاءمة ${r.relevanceScore}%`);
      if (r.qualityScore != null) bits.push(`جودة ${r.qualityScore}%`);
      if (r.hasSensitiveContent) bits.push("⚠️ محتوى حسّاس");
      toast({ title: "تم توليد الوصف والتعليق", description: bits.join(" · ") || "تم حفظه في تعريف الصورة" });
    } catch (error: any) {
      toast({ title: "تعذّر التوليد", description: error.message || "حدث خطأ", variant: "destructive" });
    } finally {
      setGeneratingCaption(false);
    }
  };

  // Delete media attachment
  const deleteAttachmentMutation = useMutation({
    mutationFn: async (id: string) => {
      return apiRequest(`/api/media-assets/${id}`, {
        method: "DELETE",
      });
    },
    onSuccess: () => {
      toast({ title: "تم حذف المرفق بنجاح" });
      refetchMediaAssets();
    },
    onError: () => {
      toast({ title: "فشل في حذف المرفق", variant: "destructive" });
    },
  });

  // Reorder media attachments
  const reorderAttachmentsMutation = useMutation({
    mutationFn: async (assetIds: string[]) => {
      return apiRequest(`/api/articles/${article?.id}/media-assets/reorder`, {
        method: "POST",
        body: JSON.stringify({ assetIds }),
        headers: { "Content-Type": "application/json" },
      });
    },
    onSuccess: () => {
      refetchMediaAssets();
    },
    onError: () => {
      toast({ title: "فشل في إعادة ترتيب المرفقات", variant: "destructive" });
    },
  });

  // Drag and drop sensors for attachments reordering
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  // Handle drag end for attachments reordering
  const handleAttachmentDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (active.id !== over?.id) {
      const ordered = listEditableAttachments(mediaAssets);
      const oldIndex = ordered.findIndex((a: any) => a.id === active.id);
      const newIndex = ordered.findIndex((a: any) => a.id === over?.id);
      if (oldIndex !== -1 && newIndex !== -1) {
        const newOrder = arrayMove(ordered, oldIndex, newIndex);
        reorderAttachmentsMutation.mutate(newOrder.map((a: any) => a.id));
      }
    }
  };

  // Add new attachment
  const addAttachmentMutation = useMutation({
    mutationFn: async (data: { mediaFileId: string; altText?: string }) => {
      const maxOrder = mediaAssets.reduce((max: number, asset: any) => 
        Math.max(max, asset.displayOrder ?? 0), 0);
      return apiRequest(`/api/articles/${article?.id}/media-assets`, {
        method: "POST",
        body: JSON.stringify({
          mediaFileId: data.mediaFileId,
          altText: data.altText || "مرفق",
          displayOrder: maxOrder + 1,
          locale: "ar",
        }),
        headers: { "Content-Type": "application/json" },
      });
    },
    onSuccess: () => {
      toast({ title: "تم إضافة المرفق بنجاح" });
      refetchMediaAssets();
      setShowAttachmentUploadDialog(false);
    },
    onError: () => {
      toast({ title: "فشل في إضافة المرفق", variant: "destructive" });
    },
  });

  const isSaving = saveArticleMutation.isPending;
  const isGeneratingAI = 
    generateSummaryMutation.isPending || 
    generateTitlesMutation.isPending || 
    generateSmartContentMutation.isPending ||
    generateAllInOneMutation.isPending ||
    generateSeoMutation.isPending ||
    autoClassifyMutation.isPending;

  // Early return if user doesn't have permission
  if (!isUserLoading && user && !canAccessEditor) {
    return null;
  }

  const keepFormForCreatedDraft = !isNewArticle && !!id && createdDraftIdRef.current === id;

  // Editing an existing article: show loading / error instead of an empty form
  if (!isNewArticle && !keepFormForCreatedDraft && (isUserLoading || isArticleLoading)) {
    return (
      <DashboardLayout>
        <div className="flex flex-col items-center justify-center gap-3 py-24 text-muted-foreground" data-testid="article-editor-loading">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-sm">جاري تحميل المقال...</p>
        </div>
      </DashboardLayout>
    );
  }

  if (!isNewArticle && (isArticleError || (isArticleFetched && !article?.id))) {
    const message =
      articleError instanceof Error && articleError.message
        ? articleError.message
        : "تعذر جلب بيانات المقال. تحقق من الصلاحيات أو أعد المحاولة.";
    return (
      <DashboardLayout>
        <div className="mx-auto max-w-lg space-y-4 py-16 text-center" data-testid="article-editor-error">
          <AlertCircle className="mx-auto h-10 w-10 text-destructive" />
          <h2 className="text-lg font-semibold">تعذر تحميل المقال</h2>
          <p className="text-sm text-muted-foreground">{message}</p>
          <div className="flex items-center justify-center gap-2">
            <Button variant="outline" onClick={() => refetchArticle()} data-testid="button-retry-load-article">
              <RefreshCw className="h-4 w-4 ml-2" />
              إعادة المحاولة
            </Button>
            <Button variant="ghost" asChild>
              <Link href={isOpinionAuthor ? "/dashboard/opinion-author" : "/dashboard/articles"}>
                العودة
              </Link>
            </Button>
          </div>
        </div>
      </DashboardLayout>
    );
  }

  const plainContentText = (content || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  const plainContentLength = plainContentText.length;
  const plainContentWords = plainContentText ? plainContentText.split(" ").filter(Boolean).length : 0;
  const estimatedReadingMinutes = plainContentWords > 0 ? Math.max(1, Math.ceil(plainContentWords / 200)) : 0;
  // «ابقَ واحفظ» ممكن حيث يعمل الحفظ التلقائي (مسودة)؛ الخبر المنشور يحفظه زر «حفظ».
  const canAutosaveCurrentDraft = isNewArticle || canServerAutosaveExistingDraft({ status, reviewStatus });
  const saveView = editorSaveView({
    saving: serverSaving || isSaving,
    failed: serverSaveFailed,
    dirty: hasUnsavedChanges,
    isNewArticle,
  });

  const publishReadiness = [
    { id: "title", label: "العنوان", targetId: "editor-section-title", ok: Boolean(title?.trim()) },
    { id: "content", label: "المحتوى", targetId: "editor-section-content", ok: plainContentLength >= 20 },
    { id: "category", label: "التصنيف", targetId: "editor-section-category", ok: isOpinionAuthor || Boolean(categoryId) },
    { id: "image", label: "الصورة", targetId: "editor-section-media", ok: isOpinionAuthor || Boolean(imageUrl) },
    { id: "seo", label: "SEO", targetId: "editor-section-seo", ok: Boolean((metaTitle || title)?.trim()) && Boolean((metaDescription || excerpt)?.trim()) },
  ];
  const readinessReady = publishReadiness.filter((item) => item.ok).length;
  const readinessTotal = publishReadiness.length;

  const scrollToEditorSection = (targetId: string) => {
    if (typeof document === "undefined") return;
    if (targetId === "editor-section-title" && !titleCardOpen) {
      setTitleCardOpen(true);
    }
    const el = document.getElementById(targetId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  // «حِبر»: حالة واحدة في كل لحظة من بيانات المحرر نفسها (بلا نداءات ذكاء إضافية).
  const hibrBannedWords = (bannedWordBlock?.bannedWords ?? [])
    .map((w) => w.word)
    .filter((w): w is string => Boolean(w));
  const hibrPending = publishReadiness.filter((item) => !item.ok).length + (hibrBannedWords.length > 0 ? 1 : 0);
  const hibrScene: HibrScene | null = (() => {
    if (!editorV2) return null;
    if (hibrBannedWords.length > 0) {
      return {
        key: `banned-${hibrBannedWords.join("|")}`,
        targetId: "editor-section-content",
        mood: "worry",
        text: `في النص عبارة ممنوعة: «${hibrBannedWords[0]}»${
          hibrBannedWords.length > 1 ? ` و${hibrBannedWords.length - 1} غيرها` : ""
        }. عدّلها، وإلا يُحجز الخبر لرئيس التحرير.`,
        actions: [{ label: "اذهب للنص", primary: true, onClick: () => scrollToEditorSection("editor-section-content") }],
      };
    }
    if (!title?.trim()) {
      return {
        key: "title",
        targetId: "editor-section-title",
        mood: "hop",
        text: "ابدأ بالعنوان: من فعل ماذا، وأين. وأنا أتابع معك الباقي.",
      };
    }
    if (plainContentLength < 20) {
      return {
        key: "content",
        targetId: "editor-section-content",
        mood: "read",
        text: "اكتب نص الخبر. وأنت تكتب أهدأ وأبتعد، وإذا احتجتني اضغط عليّ.",
      };
    }
    if (!imageUrl && !isInfographicMode) {
      const actions: HibrScene["actions"] = [
        { label: "من المكتبة", primary: true, onClick: () => setShowMediaPicker(true) },
      ];
      if (canGenerateImages) {
        actions.push({
          label: "توليد بالذكاء",
          onClick: () =>
            document
              .querySelector('[data-testid="ai-image-studio-block"]')
              ?.scrollIntoView({ behavior: "smooth", block: "center" }),
        });
      }
      return {
        key: "image",
        targetId: "editor-section-hero-image",
        mood: "worry",
        text: "الخبر بلا صورة بارزة. اختر من المكتبة أو ولّد صورة بالنمط المختار.",
        actions,
      };
    }
    if (!categoryId) {
      return {
        key: "category",
        targetId: "editor-section-category",
        mood: "hop",
        text: "ما اخترت تصنيفًا بعد.",
        actions: [{ label: "تصنيف ذكي", primary: true, onClick: () => autoClassifyMutation.mutate() }],
      };
    }
    if (!publishReadiness.find((item) => item.id === "seo")?.ok) {
      return {
        key: "seo",
        targetId: "editor-section-seo",
        mood: "hop",
        text: "عنوان ووصف الظهور في البحث ناقصان.",
        actions: [{ label: "توليد SEO", primary: true, onClick: () => generateSeoMutation.mutate() }],
      };
    }
    if (status === "published") {
      return {
        key: "live",
        targetId: "editor-section-readiness",
        mood: "idle",
        text: "الخبر منشور. أي تعديل يُحفظ بزر «تحديث».",
      };
    }
    const goLabel = canPublish ? (publishType === "scheduled" ? "جدولة" : "نشر") : "إرسال للمراجعة";
    return {
      key: "ready",
      targetId: "editor-section-readiness",
      mood: "joy",
      celebrate: true,
      text: `كل شيء جاهز. اضغط «${goLabel}» متى ما أردت.`,
    };
  })();

  // ── محرر كاتب الرأي (المرحلة 4): «قبل الإرسال» وملاحظة المحرر وكتلة الصورة ──
  const writerReadinessItems = buildWriterReadiness({
    title: title || "",
    hasImage: Boolean(imageUrl),
    words: plainContentWords,
    slotMissing: Boolean(isOpinionAuthor && writerOwnSchedule?.canChoose),
    slotLabel: formatWriterSlot(writerOwnSchedule?.banner?.weekday, writerOwnSchedule?.banner?.publishTime),
  });
  const writerNoteVisible = Boolean(isOpinionAuthor && reviewStatus === "needs_changes" && reviewNotes);
  const writerNotePassage = writerNoteVisible ? findQuotedPassage(reviewNotes, plainContentText) : null;
  const writerNoteCard = writerNoteVisible ? (
    <WriterEditorNoteCard
      notes={reviewNotes || ""}
      passage={writerNotePassage}
      onShowPassage={() => highlightPassageInEditor(editorInstance, writerNotePassage)}
    />
  ) : null;
  const writerImageBlock = isOpinionAuthor ? (
    <div className="space-y-2" data-testid="writer-image-block">
      {imageUrl ? (
        <div className="relative overflow-hidden rounded-[18px] bg-[#EEF2F6]">
          <img src={imageUrl} alt="" className="aspect-[16/9] w-full object-cover" data-testid="img-preview" />
          <div className="absolute bottom-3 start-3 flex gap-2">
            <button
              type="button"
              onClick={() => document.getElementById("writer-image-upload")?.click()}
              disabled={isUploadingImage || isLockedByOther}
              className="h-9 rounded-full bg-white/95 px-4 text-sm text-[#1B2B3A] shadow-sm"
              data-testid="button-upload-image"
            >
              تغيير الصورة
            </button>
            <button
              type="button"
              onClick={() => {
                setImageUrl("");
                setIsAiGeneratedImage(false);
                setThumbnailUrl("");
                setHeroImageMediaId(null);
                setImageFocalPoint(null);
              }}
              disabled={isLockedByOther}
              className="h-9 rounded-full bg-white/95 px-4 text-sm text-[#B42318] shadow-sm"
              data-testid="button-delete-image"
            >
              حذف
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3.5 rounded-[22px] bg-white px-4 py-4 shadow-[0_2px_14px_rgba(27,43,58,0.06)] dark:bg-card sm:px-6">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EAF5FD] text-[#1E9BE6] dark:bg-primary/10 dark:text-primary">
            {isUploadingImage ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold text-[#1B2B3A] dark:text-foreground">صورة المقال</span>
            <span className="block text-[13px] text-[#55667A] dark:text-muted-foreground">اختيارية. قد تستبدلها هيئة التحرير إن لم تناسب.</span>
          </span>
          <button
            type="button"
            onClick={() => document.getElementById("writer-image-upload")?.click()}
            disabled={isUploadingImage || isLockedByOther}
            className="inline-flex h-10 shrink-0 items-center rounded-full px-3 text-sm font-semibold text-[#0B6FA8] hover:bg-[#EAF5FD] disabled:opacity-60 dark:text-primary dark:hover:bg-muted"
            data-testid="button-upload-image"
          >
            أضف صورة
          </button>
        </div>
      )}
      {isUploadingImage && (
        <div className="space-y-1.5" role="status" aria-live="polite" data-testid="hero-upload-progress">
          <p className="text-xs text-muted-foreground">{newsImageUploadLabel(imageUploadProgress)}</p>
          <Progress value={imageUploadProgress.percent} className="h-1.5" />
        </div>
      )}
      <input
        id="writer-image-upload"
        type="file"
        accept="image/jpeg,image/jpg,image/png,image/webp,image/avif,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.avif,.heic,.heif"
        onChange={handleImageUpload}
        className="hidden"
      />
    </div>
  ) : null;

  const statusBadgeInfo = (() => {
    if (isNewArticle) {
      return { label: "مسودة جديدة", className: "border-border/80 bg-muted/60 text-muted-foreground" };
    }
    if (status === "published") {
      return { label: "منشور", className: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" };
    }
    if (status === "scheduled") {
      return { label: "مجدول", className: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300" };
    }
    if (status === BOT_DRAFT_READY_STATUS) {
      return { label: "جاهز للنشر", className: "border-indigo-500/30 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" };
    }
    if (reviewStatus === "pending_review") {
      return { label: "قيد المراجعة", className: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300" };
    }
    if (reviewStatus === "needs_changes") {
      return { label: "يحتاج تعديل", className: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300" };
    }
    return { label: "مسودة", className: "border-border/80 bg-muted/60 text-muted-foreground" };
  })();

  {/* ألبوم الصور + مرفقات كاملة — في الوسائط وليس تحت SEO (مخفي عن كتّاب الرأي).
                يظهر في الخبر الجديد أيضًا: الصور تُرفع دون رقم خبر وتُحفظ مع أول حفظ أو إرسال للمراجعة. */}
  // في المحرر الجديد: الألبوم تحت بوكس المحتوى مباشرة، ومرفقاته في الشريط الجانبي فقط (كانت مكررة).
  const albumCardNode = !isOpinionAuthor ? (
              <Collapsible open={albumOpen} onOpenChange={setAlbumOpen}>
              <Card data-testid="card-media-album">
                <CollapsibleTrigger asChild>
                <CardHeader className="cursor-pointer hover:bg-muted/50 transition-colors" data-testid="collapsible-media-album">
                  <CardTitle className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2">
                      <LayoutGrid className="h-4 w-4 text-primary" />
                      ألبوم الصور
                    </span>
                    <span className="flex items-center gap-2">
                      <Badge variant="outline" className="text-xs">
                        {albumImages.length} صورة
                      </Badge>
                      <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${albumOpen ? 'rotate-180' : ''}`} />
                    </span>
                  </CardTitle>
                  <p className="text-xs text-muted-foreground">
                    صور إضافية تظهر داخل المقال
                  </p>
                </CardHeader>
                </CollapsibleTrigger>
                <CollapsibleContent>
                <CardContent className="space-y-4 pt-0">
                  <div className="flex justify-end">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setShowAlbumUploadDialog(true)}
                      disabled={isUploadingAlbumImage}
                      className="gap-2"
                      data-testid="button-add-album-image"
                    >
                      {isUploadingAlbumImage ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <ImagePlus className="h-4 w-4" />
                      )}
                      إضافة صور
                    </Button>
                  </div>
                  {albumImages.length > 0 ? (
                    <div className="grid grid-cols-2 gap-3">
                      {albumImages.map((url, index) => (
                        <div
                          key={`album-${index}`}
                          className="relative group rounded-lg overflow-hidden border bg-muted/30"
                          data-testid={`album-image-${index}`}
                        >
                          <img
                            src={url}
                            alt={`صورة الألبوم ${index + 1}`}
                            className="block w-full max-w-full h-auto transition-transform group-hover:scale-105"
                            loading="lazy"
                          />
                          <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-all flex items-center justify-center opacity-0 group-hover:opacity-100">
                            <Button
                              variant="destructive"
                              size="icon"
                              className="h-8 w-8"
                              onClick={() => {
                                const newImages = albumImages.filter((_, i) => i !== index);
                                setAlbumImages(newImages);
                                toast({
                                  title: "تم حذف الصورة",
                                  description: "تم حذف الصورة من الألبوم",
                                });
                              }}
                              aria-label={`حذف صورة الألبوم ${index + 1}`}
                              title={`حذف صورة الألبوم ${index + 1}`}
                              data-testid={`button-delete-album-image-${index}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                          <div className="absolute top-2 right-2 bg-black/60 text-white text-xs px-2 py-1 rounded-full">
                            {index + 1}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="border-2 border-dashed rounded-lg p-8 text-center bg-muted/20">
                      <LayoutGrid className="h-10 w-10 mx-auto mb-3 text-muted-foreground/50" />
                      <p className="text-sm text-muted-foreground mb-2">لا توجد صور في الألبوم</p>
                      <p className="text-xs text-muted-foreground">اضغط على «إضافة صور» لرفع صور جديدة</p>
                    </div>
                  )}
                  {isUploadingAlbumImage && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">جاري رفع الصور...</span>
                        <span className="font-medium">{uploadingAlbumProgress}%</span>
                      </div>
                      <Progress value={uploadingAlbumProgress} className="h-2" />
                    </div>
                  )}

                  {/* المرفقات تُربط برقم الخبر (/api/articles/:id/media-assets)، فتنتظر إنشاء المسودة */}
                  {!isNewArticle && !editorV2 && (
                  <div className="space-y-4 pt-4 border-t">
                    <div className="flex items-center justify-between gap-2">
                      <div className="space-y-1">
                        <Label className="text-base flex items-center gap-2">
                          <Paperclip className="h-4 w-4" />
                          المرفقات
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          صور من البريد أو واتساب — يمكن إعادة ترتيبها بالسحب
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="text-xs">
                          {editableAttachments.length} مرفق
                        </Badge>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setShowAttachmentUploadDialog(true)}
                          className="gap-2"
                          data-testid="button-add-attachment"
                        >
                          <ImagePlus className="h-4 w-4" />
                          إضافة
                        </Button>
                      </div>
                    </div>
                    {editableAttachments.some((a) => !mediaAssetUrl(a)) && (
                      <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-md px-3 py-2">
                        يوجد مرجع مرفق بلا صورة ظاهرة — احذفه من البطاقة التي تحمل علامة «!» إن لم تعد تحتاجه.
                      </p>
                    )}
                    {editableAttachments.length > 0 ? (
                      <div className="max-h-[400px] overflow-y-auto rounded-lg border bg-muted/10 p-2" dir="rtl">
                        <DndContext
                          sensors={sensors}
                          collisionDetection={closestCenter}
                          onDragEnd={handleAttachmentDragEnd}
                        >
                          <SortableContext
                            items={editableAttachments.map((asset: any) => asset.id)}
                            strategy={rectSortingStrategy}
                          >
                            <div className="grid grid-cols-2 gap-3">
                              {editableAttachments.map((asset: any, index: number) => (
                                  <SortableAttachmentItem
                                    key={asset.id}
                                    asset={asset}
                                    index={index}
                                    onDelete={(id) => deleteAttachmentMutation.mutate(id)}
                                    isDeleting={deleteAttachmentMutation.isPending}
                                  />
                                ))}
                            </div>
                          </SortableContext>
                        </DndContext>
                      </div>
                    ) : (
                      <div className="border-2 border-dashed rounded-lg p-6 text-center bg-muted/20">
                        <Paperclip className="h-8 w-8 mx-auto mb-2 text-muted-foreground/50" />
                        <p className="text-sm text-muted-foreground">لا توجد مرفقات</p>
                      </div>
                    )}
                  </div>
                  )}
                </CardContent>
                </CollapsibleContent>
              </Card>
              </Collapsible>
  ) : null;

  // الإحالة للأخبار المسودة، لمن يحرر أي خبر ولا يملك قرار النشر.
  const canReferToChief = Boolean(
    user &&
      !isOpinionAuthor &&
      !canApproveHeld &&
      hasPermission(user, PERMISSION_CODES.ARTICLES_EDIT_ANY) &&
      articleType !== "opinion" &&
      (isNewArticle || status === "draft") &&
      !referralPending,
  );

  const handleReferToChief = async (request: ChiefReferralRequest) => {
    setReferSubmitting(true);
    try {
      const saved = await handleSave(false, { skipNavigate: true, skipToast: true });
      if (!saved.ok) return;
      await apiRequest("/api/admin/publish-holds/refer", {
        method: "POST",
        body: JSON.stringify({ articleId: saved.articleId, ...request }),
      });
      setReferDialogOpen(false);
      await queryClient.invalidateQueries({ queryKey: [`/api/admin/publish-holds/status?ids=${saved.articleId}`] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/publish-holds/board"] });
      toast({ title: "أُحيل الخبر لرئيس التحرير", description: "يبقى مسودة عندك، وسيصلك قراره." });
      if (isNewArticle) navigate(`/dashboard/articles/${saved.articleId}/edit`, { replace: true });
    } catch (error) {
      toast({
        title: "تعذرت الإحالة",
        description: error instanceof Error ? error.message : "حاول مجددًا",
        variant: "destructive",
      });
    } finally {
      setReferSubmitting(false);
    }
  };

  const handleWithdrawReferral = async () => {
    if (!referralHold || !id) return;
    setReferWithdrawing(true);
    try {
      await apiRequest(`/api/admin/publish-holds/${referralHold.id}/withdraw`, { method: "POST" });
      await queryClient.invalidateQueries({ queryKey: [`/api/admin/publish-holds/status?ids=${id}`] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/publish-holds/board"] });
      toast({ title: "سُحبت الإحالة", description: "الخبر مسودة عادية الآن." });
    } catch (error) {
      toast({
        title: "تعذر سحب الإحالة",
        description: error instanceof Error ? error.message : "حاول مجددًا",
        variant: "destructive",
      });
    } finally {
      setReferWithdrawing(false);
    }
  };

  return (
    <DashboardLayout fullBleed={isOpinionAuthor}>
      <BannedWordNotice block={bannedWordBlock} content={content} onDismiss={() => setBannedWordBlock(null)} />
      <ChiefReferralDialog
        open={referDialogOpen}
        onOpenChange={setReferDialogOpen}
        defaultScheduledAt={publishType === "scheduled" && scheduledAt ? scheduledAt : null}
        submitting={referSubmitting || isSaving}
        onSubmit={(request) => void handleReferToChief(request)}
      />
      {/* Draft Recovery Dialog */}
      {/* Title Proofread Dialog */}
      <TitleProofreadDialog
        open={showTitleProofreadDialog}
        onOpenChange={setShowTitleProofreadDialog}
        result={titleProofreadResult}
        onApplySuggestion={handleTitleChange}
      />

      {/* Proofread Dialog - Display spelling issues without auto-applying */}
      <ProofreadDialog
        open={showProofreadDialog}
        onOpenChange={setShowProofreadDialog}
        issues={proofreadIssues}
        setIssues={setProofreadIssues}
        content={content}
        setContent={setContent}
      />

      {/* معاينة حية لـ«تحرير وتوليد شامل» أثناء البث */}
      <EditAndGenerateStreamDialog
        open={editStream.open}
        onOpenChange={setEditStreamOpen}
        preview={editStream.preview}
        phases={editStream.phases}
        startedAt={editStream.startedAt}
      />

      {/* محرر سبق — مهام التحرير الموحد */}
      <SabqEditorAssistant
        open={showSabqAssistant}
        onOpenChange={setShowSabqAssistant}
        articleTitle={title}
        articleContent={content}
        onApplyHeadline={handleTitleChange}
        onApplyBody={(html) => {
          setContent(html);
          editorInstance?.commands.setContent(html);
        }}
      />

      {/* المغادرة عبر روابط اللوحة مع تغييرات غير محفوظة */}
      <AlertDialog open={leaveHref !== null} onOpenChange={(open) => { if (!open) setLeaveHref(null); }}>
        <AlertDialogContent dir="rtl" data-testid="dialog-unsaved-leave">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-right">لديك تغييرات لم تُحفظ</AlertDialogTitle>
            <AlertDialogDescription className="text-right">
              {lastServerSavedAt
                ? `آخر حفظ ناجح الساعة ${formatSaveTime(lastServerSavedAt)}. إذا خرجت الآن تضيع التعديلات التي بعده.`
                : "إذا خرجت الآن تضيع التعديلات التي لم تُحفظ."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-2">
            <AlertDialogAction
              onClick={() => {
                setLeaveHref(null);
                if (canAutosaveCurrentDraft) serverAutosave.saveNow();
              }}
              data-testid="button-unsaved-stay"
            >
              {canAutosaveCurrentDraft ? "ابقَ واحفظ" : "ابقَ في المحرر"}
            </AlertDialogAction>
            <AlertDialogCancel
              onClick={() => {
                const target = leaveHref;
                leaveGuardRef.current = false;
                setLeaveHref(null);
                if (target) navigate(target);
              }}
              className="text-destructive"
              data-testid="button-unsaved-leave"
            >
              اخرج دون حفظ
            </AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={showDraftRecoveryDialog} onOpenChange={setShowDraftRecoveryDialog}>
        <AlertDialogContent className="max-w-md" data-testid="dialog-draft-recovery">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-right">
              <RotateCcw className="h-5 w-5 text-blue-500" />
              استعادة المسودة المحفوظة
            </AlertDialogTitle>
            <AlertDialogDescription className="text-right">
              {recoveredDraft && (
                <div className="space-y-2">
                  <p>تم العثور على مسودة محفوظة تلقائياً:</p>
                  <div className="bg-muted p-3 rounded-md text-sm space-y-1">
                    {recoveredDraft.title && (
                      <p><strong>العنوان:</strong> {recoveredDraft.title.substring(0, 50)}...</p>
                    )}
                    <p className="text-muted-foreground text-xs">
                      <Clock className="h-3 w-3 inline ml-1" />
                      {new Date(recoveredDraft.savedAt).toLocaleString('ar-SA-u-ca-gregory')}
                    </p>
                  </div>
                  <p className="text-amber-600 dark:text-amber-400 text-sm">
                    هل تريد استعادة هذه المسودة أم تجاهلها؟
                  </p>
                </div>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-row-reverse gap-2">
            <AlertDialogAction
              onClick={() => {
                if (recoveredDraft) {
                  restoreDraftFromLocalStorage(recoveredDraft);
                }
                setShowDraftRecoveryDialog(false);
              }}
              className="gap-2"
              data-testid="button-restore-draft"
            >
              <RotateCcw className="h-4 w-4" />
              استعادة المسودة
            </AlertDialogAction>
            <AlertDialogCancel
              onClick={() => {
                clearDraftFromLocalStorage();
                setShowDraftRecoveryDialog(false);
              }}
              className="gap-2"
              data-testid="button-discard-draft"
            >
              <Trash2 className="h-4 w-4" />
              تجاهل
            </AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Scope wrapper for the per-card CSS below. Page background is
          deliberately left at the DashboardLayout default so this
          editor matches the rest of the dashboard. */}
      <div
        ref={editorStageRef}
        className={cn("article-editor-stage", isOpinionAuthor && "px-3 pb-28 md:px-6 lg:pb-12", editorV2 && "editor-v2 relative")}
        dir="rtl"
      >
        <style>{`
          /* محايد: بطاقات بيضاء مضغوطة ومنظمة بصرياً لغرفة الأخبار */
          .article-editor-stage .shadcn-card {
            box-shadow: 0 1px 2px hsl(var(--foreground) / 0.03) !important;
            border-width: 1px;
            border-radius: 0.875rem;
            border-color: hsl(var(--border) / 0.85);
            background-color: hsl(var(--card));
          }
          .article-editor-stage .shadcn-card > div:first-child {
            padding: 0.75rem 1.125rem 0.5rem;
          }
          .article-editor-stage .shadcn-card > div:first-child .text-2xl {
            font-size: 0.95rem;
            font-weight: 700;
            letter-spacing: -0.01em;
          }
          .article-editor-stage .shadcn-card > div:last-child {
            padding-left: 1.125rem;
            padding-right: 1.125rem;
            padding-bottom: 1rem;
          }
          .article-editor-stage .shadcn-card input:not([type="checkbox"]):not([type="radio"]),
          .article-editor-stage .shadcn-card textarea,
          .article-editor-stage .shadcn-card select,
          .article-editor-stage .shadcn-card [role="combobox"],
          .article-editor-stage .shadcn-card [role="textbox"],
          .article-editor-stage .shadcn-card .ProseMirror,
          .article-editor-stage .shadcn-card [contenteditable="true"] {
            background-color: hsl(var(--background)) !important;
          }
          .article-editor-stage .shadcn-card [data-editor-shell],
          .article-editor-stage .shadcn-card .tiptap {
            background-color: hsl(var(--background)) !important;
            border-radius: 0.75rem;
            width: 100%;
            max-width: none !important;
          }
          .article-editor-stage .shadcn-card .ProseMirror,
          .article-editor-stage .shadcn-card .rich-text-editor__content {
            width: 100% !important;
            max-width: none !important;
          }
          /* لا overflow على غلاف المحرر إطلاقاً: أي قيمة (hidden/clip) تحبس
             sticky على iOS Safari فلا يتحرك شريط الأدوات مع النزول على الجوال.
             الزوايا المدوّرة تُحفظ عبر الأبناء (الشريط والسطح) بدل القص. */
          .article-editor-stage .rich-text-editor {
            overflow: visible;
          }
          /* اللاصق هو الغلاف (شريط الأدوات + أدوات الجدول) لا الشريط وحده،
             وإلا بقيت أدوات الجدول خارج الشاشة والجدول في منتصف خبر طويل. */
          .article-editor-stage .rich-text-editor__chrome {
            position: sticky;
            /* DashboardLayout scrolls below its header, so no header offset is needed. */
            top: 0;
            z-index: 20;
            box-shadow: 0 2px 6px hsl(var(--foreground) / 0.06);
            border-start-start-radius: inherit;
            border-start-end-radius: inherit;
          }
          .article-editor-stage .rich-text-editor__toolbar {
            border-start-start-radius: inherit;
            border-start-end-radius: inherit;
          }
          .article-editor-stage .rich-text-editor__surface {
            border-end-start-radius: inherit;
            border-end-end-radius: inherit;
          }
          ${editorV2 ? EDITOR_V2_CSS + HIBR_CSS : ""}
        `}</style>
        {editorV2 && !hibrHidden && (
          <HibrBot
            containerRef={editorStageRef}
            scene={hibrScene}
            pending={hibrPending}
            onHide={() => setHibrHidden(true)}
          />
        )}
       <div className="w-full min-w-0">
        {/* Concurrent Editors Alert - Warns when other editors are working on the same article */}
        {coEditors.length > 0 && (
          <div
            className="mb-3 flex flex-wrap items-center gap-3 p-3.5 bg-amber-50 dark:bg-card border border-amber-500 dark:border-border rounded-xl"
            data-testid="alert-concurrent-editors"
          >
            <AlertCircle className="h-5 w-5 text-amber-700 dark:text-amber-400 shrink-0" />
            <div className="flex-1 min-w-[200px] text-sm text-amber-800 dark:text-amber-200">
              <span className="font-medium">
                {coEditors.length === 1
                  ? `${coEditors[0].userName} يحرّر هذا الخبر الآن أيضاً`
                  : `${coEditors.length} محررين يعملون على هذا الخبر الآن أيضاً`}
              </span>
              {coEditors.length > 1 && (
                <span className="block text-xs text-amber-700 dark:text-amber-300 mt-1">
                  {coEditors.map((e) => e.userName).join("، ")}
                </span>
              )}
              <span className="block text-xs text-amber-700 dark:text-amber-300 mt-1">
                تجنّب الكتابة فوق تعديلات زميلك. يُنصح بتحديث آخر نسخة قبل المتابعة.
              </span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="gap-2"
              onClick={() => {
                if (id) {
                  queryClient.invalidateQueries({ queryKey: ["/api/admin/articles", id] });
                }
              }}
              data-testid="button-refresh-concurrent-editors"
            >
              <RefreshCw className="h-4 w-4" />
              تحديث الآن
            </Button>
          </div>
        )}

        {draftLockedByOther && article?.id && (
          <DraftLockedEditorBanner article={article as DraftLockArticle} userId={user?.id} isSystemAdmin={isSystemAdmin} />
        )}
        {/* Lock Alert - When article is locked by another user */}
        {editLockedByOther && !draftLockedByOther && lockStatus?.lockedBy && (
          <div 
            className="mb-4 flex items-center gap-3 p-3.5 bg-red-50 dark:bg-card border border-red-500 dark:border-border rounded-xl"
            data-testid="lock-alert"
          >
            <Lock className="h-5 w-5 text-red-700 dark:text-red-400 shrink-0" />
            <span className="flex-1 text-red-700 dark:text-red-400 font-medium">
              المقال تحت إجراء التعديل من قبل {lockStatus.lockedBy.name}
            </span>
            {canTakeOverLock && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="shrink-0 border-red-500 text-red-700 hover:bg-red-100 dark:text-red-400 dark:hover:bg-red-950"
                onClick={() => setShowTakeOverDialog(true)}
                disabled={isTakingOverLock}
                data-testid="button-take-over-lock"
              >
                {isTakingOverLock && <Loader2 className="h-4 w-4 animate-spin" />}
                تجاوز القفل
              </Button>
            )}
          </div>
        )}

        <AlertDialog open={showTakeOverDialog} onOpenChange={setShowTakeOverDialog}>
          <AlertDialogContent className="max-w-md" data-testid="dialog-take-over-lock">
            <AlertDialogHeader>
              <AlertDialogTitle className="text-right">تجاوز قفل التحرير؟</AlertDialogTitle>
              <AlertDialogDescription className="text-right">
                سيتوقف {lockStatus?.lockedBy?.name || "الزميل"} عن التحرير فورًا، ويظهر له أن القفل انتقل إليك. ما لم يحفظه من تعديلات يبقى في مسودة جهازه.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="flex-row-reverse gap-2">
              <AlertDialogAction
                onClick={() => {
                  setShowTakeOverDialog(false);
                  takeOverLock();
                }}
                className="bg-red-600 hover:bg-red-700 text-white"
                data-testid="button-confirm-take-over-lock"
              >
                تجاوز وحرّر الآن
              </AlertDialogAction>
              <AlertDialogCancel data-testid="button-cancel-take-over-lock">إلغاء</AlertDialogCancel>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Lock Status Indicator - When current user owns the lock.
            لا تظهر مع وجود محررين آخرين — رسالة «حصري» بجوار «فلان يحرّر الآن
            أيضًا» كانت تقرأ كتناقض وتوحي بتصريحٍ بالمتابعة رغم التحذير. */}
        {!isNewArticle && lockStatus?.isOwner && coEditors.length === 0 && !isOpinionAuthor && (
          <div 
            className="mb-3 flex items-center gap-2 text-xs text-muted-foreground"
            data-testid="lock-status"
          >
            <Lock className="h-3 w-3 text-green-500" />
            <span>لديك حق التحرير الحصري لهذا المقال</span>
          </div>
        )}

        {/* طلب تعديل مفتوح على هذا الخبر (للمحرر فقط؛ الشريط يتحقق من الصلاحية بنفسه). */}
        {!isNewArticle && id && (
          <ArticleEditRequestsBanner articleId={id} enabled={!!user && hasAnyPermission(user, "articles.edit_any", "articles.publish")} />
        )}

        {isOpinionAuthor && (
          <WriterEditorTopBar
            heading={isNewArticle ? "مقال جديد" : "تعديل مقالي"}
            statusLabel={writerDraftIsUnsent && reviewStatus !== "needs_changes" ? "لم يُرسل بعد" : statusBadgeInfo.label}
            statusTone={writerDraftIsUnsent ? "warn" : "neutral"}
            saveState={autoSaveStatus === "saving" || autoSaveStatus === "saved" ? autoSaveStatus : "idle"}
            lastSavedAt={lastAutoSaveTime}
            onPreview={!isNewArticle && id ? () => window.open(`/dashboard/article/${id}/preview`, "_blank") : undefined}
            onSaveDraft={() => void handleWriterSaveDraft()}
            onSubmit={handleSubmitForReviewGated}
            isSaving={isSaving || submitReviewMutation.isPending}
            submitDisabled={isSaving || submitReviewMutation.isPending || isLockedByOther || hasBlockingActiveOpinionArticle}
            isResubmit={reviewStatus === "needs_changes"}
            saveLabel={status === "scheduled" || status === "published" ? "حفظ التعديلات" : "حفظ دون إرسال"}
          />
        )}
        {isOpinionAuthor && ownSubmissionBlocked ? (
          <div
            className="mx-auto mb-4 max-w-[1120px] rounded-[18px] bg-[#FFF8EC] px-4 py-3 text-sm text-[#7A4B00] shadow-[inset_0_0_0_1px_#F5DDB0]"
            data-testid="alert-media-license-required"
          >
            {MEDIA_LICENSE_REQUIRED_MESSAGE}
          </div>
        ) : null}

        {/* Page Header with Actions - Newsroom Command Bar */}
        {!isOpinionAuthor && (
        <div data-editor-topbar={editorV2 ? "" : undefined} className="mb-4 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-border/80 bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/80 px-3.5 py-2.5 sm:px-4 sm:py-3 shadow-sm">
          {/* Title & Status Row */}
          <div className="flex items-center gap-2.5 min-w-0 flex-wrap sm:flex-nowrap">
            <Button
              variant="ghost"
              size="sm"
              asChild
              className="no-min-touch-size h-8 px-2 shrink-0 rounded-lg"
              data-testid="button-back"
            >
              <Link href={isOpinionAuthor ? "/dashboard/opinion-author" : "/dashboard/articles"}>
                <a className="gap-1.5">
                  <ArrowRight className="h-4 w-4" />
                  <span className="hidden sm:inline text-xs font-medium">العودة</span>
                </a>
              </Link>
            </Button>
            <div className="hidden xs:flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 shrink-0">
              <FileText className="h-4 w-4 text-primary" />
            </div>
            <div className="min-w-0 flex-1 sm:flex-initial">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base sm:text-lg font-bold truncate leading-tight">
                  {isNewArticle ? `${contentNoun} جديد` : `تحرير ال${contentNoun}`}
                </h1>
                <span
                  className={cn(
                    "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold leading-none shrink-0",
                    statusBadgeInfo.className,
                  )}
                >
                  {statusBadgeInfo.label}
                </span>
                {plainContentWords > 0 && (
                  <span className="hidden md:inline-flex items-center gap-1 rounded-full bg-muted/70 px-2 py-0.5 text-[11px] text-muted-foreground tabular-nums shrink-0">
                    <span>{plainContentWords} كلمة</span>
                    <span>·</span>
                    <span>~{estimatedReadingMinutes} د قراءة</span>
                  </span>
                )}
              </div>
              {!editorV2 && (
                <p className="hidden sm:block text-xs text-muted-foreground mt-0.5 truncate">
                  {isNewArticle
                    ? isOpinionAuthor
                      ? "اكتب مقالك واحفظه أو أرسله إلى فريق التحرير"
                      : `اكتب ${contentNounAccusative} جديداً وحدد إعدادات النشر`
                    : `حدّث محتوى ال${contentNoun} وأعدّ إرساله`}
                </p>
              )}
            </div>
            {/* حالة الحفظ (الكمبيوتر): غير محفوظة / جارٍ الحفظ / حُفظت HH:MM / تعذّر · أعد المحاولة */}
            <EditorSavePill
              view={saveView}
              lastSavedAt={lastServerSavedAt}
              onRetry={serverAutosave.saveNow}
              className="hidden sm:inline-flex shrink-0"
              testId="editor-save-state"
            />
          </div>

          {canSwitchEditor && !editorV2 && (
            <button
              type="button"
              disabled={editorUiFlags.saving}
              onClick={async () => {
                const next = !editorUiFlags.editorV2;
                const ok = window.confirm(
                  next
                    ? "تشغيل المحرر الجديد مع «حِبر» لكل المحررين؟ يصل خلال نصف دقيقة تقريبًا."
                    : "الرجوع إلى المحرر السابق لكل المحررين؟ يصل خلال نصف دقيقة تقريبًا، ويمكن تشغيل الجديد مرة أخرى.",
                );
                if (!ok) return;
                try {
                  await editorUiFlags.setEditorV2(next);
                  toast({ title: next ? "تم تشغيل المحرر الجديد" : "رجع المحرر السابق لكل المحررين" });
                } catch (error: any) {
                  toast({ title: "تعذر التبديل", description: error?.message, variant: "destructive" });
                }
              }}
              className="no-min-touch-size shrink-0 self-start text-[11px] text-muted-foreground underline underline-offset-2 hover:text-foreground sm:self-center"
              data-testid="button-switch-editor-version"
            >
              تشغيل المحرر الجديد
            </button>
          )}

          {ownSubmissionBlocked ? (
            <div
              className="mb-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs sm:text-sm text-amber-950 dark:text-amber-100"
              data-testid="alert-media-license-required"
            >
              {MEDIA_LICENSE_REQUIRED_MESSAGE}
            </div>
          ) : null}

          {/* Actions Row */}
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center sm:justify-end">
            {editorV2 && (
              <button
                type="button"
                onClick={() => scrollToEditorSection("editor-section-readiness")}
                className={cn("ev2-pill no-min-touch-size self-start sm:self-auto", readinessReady === readinessTotal && hibrBannedWords.length === 0 && "ok")}
                data-testid="ev2-readiness-pill"
              >
                <img src={EDITOR_BOT.image} alt="" aria-hidden />
                <span className="tabular-nums">{readinessReady} من {readinessTotal} جاهز</span>
              </button>
            )}
            {/* حالة الحفظ (الجوال، في رأس الصفحة) */}
            <EditorSavePill
              view={saveView}
              lastSavedAt={lastServerSavedAt}
              onRetry={serverAutosave.saveNow}
              className="sm:hidden self-start"
              testId="editor-save-state-mobile"
            />
            <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center">
              {!isNewArticle && id && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => window.open(`/dashboard/article/${id}/preview`, '_blank')}
                  className="no-min-touch-size h-9 gap-1.5 sm:gap-2 w-full sm:w-auto justify-center"
                  data-testid="button-preview"
                >
                  <Eye className="h-4 w-4" />
                  <span className="hidden xs:inline">معاينة</span>
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleSave(false)}
                disabled={isSaving || isLockedByOther}
                className="no-min-touch-size h-9 gap-1.5 sm:gap-2 w-full sm:w-auto justify-center"
                data-testid="button-save-draft"
              >
                {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                <span className="hidden xs:inline">
                  {status === "scheduled" || status === "published" || status === BOT_DRAFT_READY_STATUS ? "حفظ التعديلات" : "حفظ كمسودة"}
                </span>
                <span className="xs:hidden">حفظ</span>
              </Button>
              {status === BOT_DRAFT_READY_STATUS && !isNewArticle && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void revertReadyToDraft()}
                  disabled={isSaving || isLockedByOther}
                  className="no-min-touch-size h-9 gap-1.5 sm:gap-2 w-full sm:w-auto justify-center"
                  data-testid="button-revert-ready-draft"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span className="hidden xs:inline">إرجاع لمسودة</span>
                </Button>
              )}
              {reviewStatus === "needs_changes" && isContributorRole && !canPublish && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={handleSubmitForReviewGated}
                  disabled={
                    submitReviewMutation.isPending ||
                    isSaving ||
                    isLockedByOther ||
                    hasBlockingActiveOpinionArticle
                  }
                  className="no-min-touch-size h-9 gap-1.5 sm:gap-2"
                  data-testid="button-resubmit-review"
                >
                  {submitReviewMutation.isPending || isSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  إرسال بعد التعديل
                </Button>
              )}
              {canReferToChief && (
                <ChiefReferralButton
                  onClick={() => setReferDialogOpen(true)}
                  disabled={isSaving || isLockedByOther || referSubmitting}
                  again={referralHold?.status === "returned"}
                />
              )}
              {referralLocked ? (
                <Button
                  size="sm"
                  onClick={() => void handleSave(false)}
                  disabled={isSaving || isLockedByOther}
                  className="no-min-touch-size h-9 gap-1.5 sm:gap-2 w-full sm:w-auto justify-center font-semibold"
                  data-testid="button-publish"
                  title="الخبر محال لرئيس التحرير: النشر له أو لمسؤول النظام"
                >
                  {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  حفظ التعديلات
                </Button>
              ) : (
              <Button
                size="sm"
                onClick={() => {
                  if (!canPublish) {
                    handleSubmitForReviewGated();
                    return;
                  }
                  void handleSave(true);
                }}
                disabled={isSaving || submitReviewMutation.isPending || isLockedByOther || hasBlockingActiveOpinionArticle}
                className={cn(
                  "no-min-touch-size h-9 gap-1.5 sm:gap-2 w-full sm:w-auto justify-center font-semibold",
                  editorV2 && readinessReady === readinessTotal && hibrBannedWords.length === 0 && "hibr-publish-glow",
                )}
                data-testid="button-publish"
              >
                {isSaving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : !isNewArticle && status === "published" ? (
                  <RefreshCw className="h-4 w-4" />
                ) : publishType === "scheduled" && canPublish && !isOpinionAuthor ? (
                  <Clock className="h-4 w-4" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                {canPublish && !isOpinionAuthor
                  ? (!isNewArticle && status === "published" ? "تحديث" : publishType === "scheduled" ? "جدولة" : "نشر")
                  : <span>{isOpinionAuthor ? "إرسال للتحرير" : "إرسال للمراجعة"}</span>
                }
              </Button>
              )}
              {editorV2 && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="no-min-touch-size h-9 w-9 shrink-0"
                      aria-label="خيارات المحرر"
                      data-testid="button-editor-more"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="min-w-[11rem]">
                    <DropdownMenuItem
                      onClick={() => setHibrHidden(!hibrHidden)}
                      data-testid="menu-toggle-hibr"
                    >
                      {hibrHidden ? `إظهار ${EDITOR_BOT.name}` : `إخفاء ${EDITOR_BOT.name}`}
                    </DropdownMenuItem>
                    {canSwitchEditor && (
                      <DropdownMenuItem
                        disabled={editorUiFlags.saving}
                        onClick={async () => {
                          const ok = window.confirm(
                            "الرجوع إلى المحرر السابق لكل المحررين؟ يصل خلال نصف دقيقة تقريبًا، ويمكن تشغيل الجديد مرة أخرى.",
                          );
                          if (!ok) return;
                          try {
                            await editorUiFlags.setEditorV2(false);
                            toast({ title: "رجع المحرر السابق لكل المحررين" });
                          } catch (error: any) {
                            toast({ title: "تعذر التبديل", description: error?.message, variant: "destructive" });
                          }
                        }}
                        data-testid="button-switch-editor-version"
                      >
                        الرجوع للمحرر السابق
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          </div>
        </div>
        )}

        {referralHold && !isOpinionAuthor && (
          <ChiefReferralBanner
            hold={referralHold}
            canApprove={canApproveHeld}
            withdrawing={referWithdrawing}
            onWithdraw={() => void handleWithdrawReferral()}
          />
        )}

        {hasBlockingActiveOpinionArticle && writerOwnSchedule?.activeArticle && (
          <div
            className="mx-auto mb-4 flex max-w-[1120px] flex-col gap-2 rounded-xl border border-amber-400/70 bg-amber-50 p-3 dark:border-amber-700/60 dark:bg-amber-900/25 sm:flex-row sm:items-center sm:justify-between"
            data-testid="banner-opinion-pipeline-busy"
          >
            <div className="flex items-start gap-2.5">
              <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
              <div>
                <p className="text-sm font-bold">
                  {writerOwnSchedule.activeArticle.stage === "scheduled"
                    ? "يوجد لديك مقال مجدول للنشر حالياً"
                    : "يوجد لديك مقال في انتظار مراجعة هيئة التحرير والجدولة"}
                </p>
                <p className="text-xs text-muted-foreground">
                  مقالتك «{writerOwnSchedule.activeArticle.title}»{" "}
                  {writerOwnSchedule.activeArticle.stage === "scheduled"
                    ? "مجدولة للنشر بالفعل."
                    : "قيد المراجعة وتحديد موعد الجدولة من هيئة التحرير."}{" "}
                  يمكنك حفظ مسودة، لكن لا يمكن إرسالها حتى يُنشر المقال الحالي.
                </p>
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="shrink-0 border-amber-400 text-amber-700 hover:bg-amber-100 dark:border-amber-600 dark:text-amber-300 dark:hover:bg-amber-900/40"
              onClick={() => navigate("/dashboard/opinion-author")}
              data-testid="button-return-opinion-workspace"
            >
              العودة للوحة الكاتب
            </Button>
          </div>
        )}

        {/* اليوم الأسبوعي لكاتب الرأي صار بندًا في «قبل الإرسال» (الشريط الجانبي، وشريط الجوال السفلي). */}

        <Dialog open={showDayGate} onOpenChange={(open) => { if (!open) { dayGateContinueRef.current = false; } setShowDayGate(open); }}>
          <DialogContent className="max-w-lg" data-testid="dialog-day-gate">
            <DialogHeader>
              <DialogTitle>قبل إرسال مقالتك — حدد يومك الأسبوعي</DialogTitle>
              <DialogDescription>
                لم تحدد بعد اليوم الذي تُنشر فيه مقالاتك أسبوعياً. اختره الآن وسيُستكمل إرسال
                مقالتك تلقائياً — مسودتك محفوظة ولن تفقد شيئاً.
              </DialogDescription>
            </DialogHeader>
            <WriterDayPicker dayLoads={writerOwnSchedule?.dayLoads ?? []} />
          </DialogContent>
        </Dialog>

        <div className={isOpinionAuthor ? "mx-auto grid max-w-[1120px] grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start" : "flex flex-col gap-5 pb-24 lg:grid lg:grid-cols-12 lg:items-start lg:pb-10"}>
          {/* Main Content Area — contents على الموبايل لدمج الترتيب مع الشريط الجانبي */}
          <div className={isOpinionAuthor ? "flex min-w-0 flex-col gap-5" : "contents lg:col-span-8 lg:flex lg:min-w-0 lg:flex-col lg:gap-5"}>
            {isOpinionAuthor && (
              <WriterEditorCanvas
                title={title}
                onTitleChange={handleTitleChange}
                titleDisabled={isLockedByOther}
                topNotice={writerNoteCard}
                image={writerImageBlock}
              >
                <RichTextEditor
                  content={content}
                  onChange={setContent}
                  placeholder="ابدأ مقالك هنا..."
                  editorRef={setEditorInstance}
                  disabled={isLockedByOther}
                  imageUploadPurpose="article-inline"
                  toolbarVariant="compact"
                />
              </WriterEditorCanvas>
            )}
            {isOpinionAuthor && (
              <div className="mx-auto w-full max-w-[760px] lg:hidden">
                <WriterEditorialNoticesMobile />
              </div>
            )}
            {/* صاحب الدورين (كاتب رأي + مراسل): يختار خبراً أو مقال رأي ما دامت المادة مسودة */}
            {isOpinionAndReporter && (isNewArticle || article?.status === "draft") && (
              <div
                className="order-[5] flex flex-wrap items-center gap-3 rounded-xl border border-border/70 bg-card p-3 shadow-sm lg:order-none"
                data-testid="dual-role-type-picker"
              >
                <span className="text-sm font-semibold">ماذا تكتب؟</span>
                <RadioGroup
                  value={articleType === "opinion" ? "opinion" : "news"}
                  onValueChange={(value: "news" | "opinion") => {
                    setArticleType(value);
                    setPreviousArticleType(value);
                  }}
                  className="flex gap-2"
                >
                  <Label htmlFor="dual-type-news" className="flex cursor-pointer items-center gap-2 rounded-lg border border-border/60 px-3 py-2 text-sm">
                    <RadioGroupItem value="news" id="dual-type-news" data-testid="dual-type-news" />
                    خبر
                  </Label>
                  <Label htmlFor="dual-type-opinion" className="flex cursor-pointer items-center gap-2 rounded-lg border border-border/60 px-3 py-2 text-sm">
                    <RadioGroupItem value="opinion" id="dual-type-opinion" data-testid="dual-type-opinion" />
                    مقال رأي
                  </Label>
                </RadioGroup>
              </div>
            )}
            {reviewStatus === "needs_changes" && reviewNotes && isContributorRole && !isOpinionAuthor && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 dark:bg-card dark:border-border p-4 space-y-3">
                <p className="text-sm font-medium text-amber-900 dark:text-amber-100">
                  يؤسفنا إبلاغكم بوجود بعض الملاحظات على {articleType === "opinion" ? "المقال" : "الخبر"}
                </p>
                <p className="text-sm text-amber-800 dark:text-amber-200/90 whitespace-pre-wrap leading-relaxed">
                  {reviewNotes}
                </p>
                <p className="text-xs text-amber-700/80 dark:text-amber-300/80">
                  بعد إجراء التعديلات، اضغط «{isOpinionAuthor || articleType === "opinion" ? "إرسال لهيئة التحرير" : "إرسال بعد التعديل"}» لإعادة إرسال {articleType === "opinion" ? "المقالة" : "الخبر"} إلى هيئة التحرير للمراجعة.
                </p>
              </div>
            )}
            {/* Reporter Info Banner - shows actual person who entered content */}
            {!isOpinionAuthor && (() => {
              const sourceMetadata = (article as any)?.sourceMetadata;
              const reporter = (article as any)?.reporter;
              const enteredBy = (article as any)?.enteredBy;
              const isOpinionArticle = articleType === "opinion";

              // Priority: 1. sourceMetadata.senderName (email/WhatsApp)
              //           2. for news: reporter (byline field) — skip for opinion
              //           3. enteredBy = submitter / editor who entered (never opinion author)
              let enteredByName: string | null = null;
              let sourceType: string | null = null;

              const isGenericName = (name: string) => {
                const genericNames = ["صحيفة سبق", "سبق", "صحيفة"];
                return genericNames.includes(name?.trim());
              };

              if (sourceMetadata?.senderName) {
                enteredByName = sourceMetadata.senderName;
                const entryMethod = sourceMetadata.type || sourceMetadata.source;
                sourceType =
                  entryMethod === "whatsapp"
                    ? "عبر الواتساب"
                    : entryMethod === "email"
                      ? "عبر البريد الذكي"
                      : null;
              } else if (
                !isOpinionArticle &&
                (reporter?.firstName || reporter?.lastName)
              ) {
                const fullName = [reporter.firstName, reporter.lastName]
                  .filter(Boolean)
                  .join(" ");
                if (fullName && !isGenericName(fullName)) {
                  enteredByName = fullName;
                  sourceType = "المراسل";
                }
              }

              if (!enteredByName && (enteredBy?.firstName || enteredBy?.lastName)) {
                const editorName = [enteredBy.firstName, enteredBy.lastName]
                  .filter(Boolean)
                  .join(" ");
                if (editorName && !isGenericName(editorName)) {
                  enteredByName = editorName;
                  sourceType = "المحرر";
                }
              }

              if (!enteredByName) return null;

              return (
                <div className="flex flex-col gap-1 p-3 bg-blue-50 dark:bg-card border border-blue-200 dark:border-border rounded-lg text-sm">
                  <div className="flex items-center gap-2">
                    <User className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    <span className="text-blue-700 dark:text-blue-300">
                      أُدخلت المادة في النظام بواسطة:{" "}
                      <strong>{enteredByName}</strong>
                      {sourceType && (
                        <span className="text-blue-500 dark:text-blue-400 mr-2">
                          ({sourceType})
                        </span>
                      )}
                    </span>
                  </div>
                  {isOpinionArticle && (
                    <p className="text-xs text-blue-600/80 dark:text-blue-400/80 pr-6">
                      هذا المحرّر الذي أدخل المادة — كاتب الرأي الظاهر للقارئ يُختار من
                      «كاتب المقال» في الشريط الجانبي.
                    </p>
                  )}
                </div>
              );
            })()}
            {/* Content panel — title/subtitle unified; order يتحكم بترتيب الموبايل */}
            {!isOpinionAuthor && (<>
            <div className="contents" data-editor-panel="content-head">
            {/* Title & Subtitle with AI */}
            <Collapsible
              open={titleCardOpen}
              onOpenChange={setTitleCardOpen}
              className="order-[20] lg:order-none"
              id="editor-section-title"
            >
            <Card>
              <CardHeader className="py-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex min-w-0 items-center gap-2 text-base">
                    <span>العنوان الرئيسي</span>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums",
                        (title || "").length > 180
                          ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                          : "bg-muted text-muted-foreground",
                      )}
                      data-testid="title-char-count"
                    >
                      {(title || "").length}/200
                    </span>
                  </CardTitle>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isInfographic && (
                      <InfographicAiDialog
                        content={content}
                        title={title}
                        category={categories?.find(c => c.id === categoryId)?.nameAr}
                        onApplySuggestions={handleApplyInfographicSuggestions}
                      />
                    )}
                    <CollapsibleTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="no-min-touch-size h-8 w-8 lg:hidden"
                        data-testid="button-toggle-title-card"
                        aria-label={titleCardOpen ? "طي العنوان" : "فتح العنوان"}
                      >
                        <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${titleCardOpen ? "rotate-180" : ""}`} />
                      </Button>
                    </CollapsibleTrigger>
                  </div>
                </div>
                {!titleCardOpen && (
                  <p className="mt-2 truncate text-sm text-muted-foreground lg:hidden" data-testid="title-card-collapsed-preview">
                    {(title || "").trim() || "عنوان…"}
                  </p>
                )}
              </CardHeader>
              <CollapsibleContent>
              <CardContent className="space-y-3 pt-0">
                <div className={cn("flex gap-2", editorV2 ? "items-start" : "items-center")}>
                  {editorV2 ? (
                    <AutoGrowTitle
                      value={title}
                      onChange={handleTitleChange}
                      placeholder="اكتب عنوان المقال الرئيسي..."
                      disabled={isLockedByOther}
                    />
                  ) : (
                  <Input
                    value={title}
                    onChange={(e) => handleTitleChange(e.target.value)}
                    placeholder="اكتب عنوان المقال الرئيسي..."
                    className="min-w-0 flex-1 h-11 text-base sm:text-lg font-bold placeholder:font-normal placeholder:text-sm sm:placeholder:text-base"
                    disabled={isLockedByOther}
                    data-testid="input-title"
                  />
                  )}
                  {!isOpinionAuthor && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => proofreadTitleMutation.mutate()}
                      disabled={proofreadTitleMutation.isPending || !title || !title.trim() || isLockedByOther}
                      title="تدقيق لغوي للعنوان"
                      className="no-min-touch-size h-11 px-2.5 sm:px-3 gap-1.5 shrink-0"
                      data-testid="button-proofread-title"
                    >
                      {proofreadTitleMutation.isPending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <SpellCheck className="h-4 w-4" />
                      )}
                      <span className="hidden sm:inline text-xs font-medium">تدقيق</span>
                    </Button>
                  )}
                  {!isOpinionAuthor && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleGenerateTitle}
                      disabled={isGeneratingAI || !content || typeof content !== 'string' || !content.trim()}
                      title="اقتراح من الذكاء الاصطناعي"
                      className="no-min-touch-size h-11 px-2.5 sm:px-3 gap-1.5 shrink-0 border-primary/25 bg-primary/[0.04] hover:bg-primary/10 text-primary"
                      data-testid="button-ai-title"
                    >
                      {isGeneratingAI ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Sparkles className="h-4 w-4" />
                      )}
                      <span className="hidden sm:inline text-xs font-medium">اقتراح</span>
                    </Button>
                  )}
                </div>
                {!isOpinionAuthor && <EditorTitleCheckNotice articleId={id} />}
                {!isOpinionAuthor && (!editorV2 || plainContentWords >= 15) && (
                  <InlineHeadlineSuggestions
                    language="ar"
                    editorInstance={editorInstance}
                    currentTitle={title}
                    onTitleChange={setTitle}
                    onSlugChange={setSlug}
                  />
                )}

                {/* Subtitle integrated cleanly inside the same Headline card - Hidden for opinion articles */}
                {articleType !== "opinion" && !isOpinionAuthor && (
                  <div className="border-t border-border/60 pt-3 mt-1 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="editor-input-subtitle" className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                        <span>العنوان الفرعي</span>
                        <span className="font-normal text-[11px] opacity-75">(اختياري)</span>
                      </label>
                      <span className="text-[11px] tabular-nums text-muted-foreground" data-testid="subtitle-char-count">
                        {(subtitle || "").length}/120
                      </span>
                    </div>
                    <Input
                      id="editor-input-subtitle"
                      value={subtitle}
                      onChange={(e) => setSubtitle(e.target.value)}
                      placeholder="عنوان فرعي مساند يوضّح زاوية الخبر (اختياري)..."
                      maxLength={120}
                      disabled={isLockedByOther}
                      className="h-9 text-sm"
                      data-testid="input-subtitle"
                    />
                    {(subtitle || "").length > 100 && (
                      <p className="text-xs text-amber-500">قريب من الحد الأقصى</p>
                    )}
                  </div>
                )}
              </CardContent>
              </CollapsibleContent>
            </Card>
            </Collapsible>
            </div>

            </>)}

            {/* Media panel — مباشرة بعد العنوان وقبل المحتوى */}
            {!isOpinionAuthor && (
            <div className="order-[40] space-y-3.5 lg:order-none" data-editor-panel="media" id="editor-section-media">
            {/* Featured Image */}
            {isInfographicMode && (
              <div
                className="flex items-center gap-2.5 rounded-xl border border-primary/20 bg-primary/5 px-3.5 py-2.5 text-xs leading-6 text-foreground"
                role="note"
                data-testid="infographic-mode-note"
              >
                <BarChart3 className="h-4 w-4 shrink-0 text-primary" />
                <p className="min-w-0 flex-1">
                  <span className="font-semibold">وضع الإنفوجرافيك:</span> ارفع الإنفوجرافيك الكامل ليظهر داخل المادة، وصورة عرضية للواجهة والبطاقات.
                </p>
              </div>
            )}
            {!editorV2 && !isOpinionAuthor && !isInfographicMode && showFeaturedImageHint && (
              <div
                className="flex items-center gap-2.5 rounded-xl border border-primary/20 bg-primary/5 px-3.5 py-2 text-xs"
                role="note"
                data-testid="featured-image-guidance"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-primary" />
                <p className="min-w-0 flex-1 leading-5 text-muted-foreground">
                  أضف الصورة البارزة هنا بعد العنوان، ثم أكمل كتابة المحتوى أسفلها.
                </p>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="no-min-touch-size -ml-1 h-6 w-6 shrink-0 text-muted-foreground"
                  onClick={() => setShowFeaturedImageHint(false)}
                  aria-label="إخفاء إرشاد الصورة البارزة"
                  data-testid="button-dismiss-featured-image-guidance"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
            <div className={cn(isInfographicMode && "grid items-start gap-3.5 2xl:grid-cols-2")}>
            <Card id="editor-section-hero-image">
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2">
                    <ImageIcon className="h-4 w-4 text-primary" />
                    {isInfographicMode ? (
                      <span><span className="text-primary">1</span> · الإنفوجرافيك الكامل</span>
                    ) : (
                      <span>الصورة البارزة</span>
                    )}
                  </CardTitle>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
                      imageUrl
                        ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {imageUrl ? (isAiGeneratedImage ? "مرفقة · AI" : "مرفقة") : "غير محددة"}
                  </span>
                </div>
                {isInfographicMode && (
                  <p className="text-xs text-muted-foreground">يظهر داخل المادة بطوله كاملًا، دون قص</p>
                )}
              </CardHeader>
              <CardContent className="space-y-3.5">
                {/* شريط الاقتراح التلقائي: لا صورة بعد + عنوان مكتوب → أفضل صور
                    الأرشيف ملاءمةً للخبر، باختيار بنقرة واحدة */}
                {!imageUrl && !isOpinionAuthor && !isInfographicMode && (
                  <HeroImageSuggestions
                    articleTitle={title}
                    articleContent={content}
                    onPick={applyLibraryImage}
                    onOpenLibrary={() => setShowMediaPicker(true)}
                  />
                )}
                {/* تعريف بارز يتيم بعد مسح الصورة — كان يختفي مع اختفاء نموذج الشرح. */}
                {!imageUrl && !isOpinionAuthor && (() => {
                  const orphanHero = mediaAssets.find((a: any) => a.displayOrder === 0);
                  if (!orphanHero?.id) return null;
                  return (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                      <span>يوجد تعريف صورة بارزة بلا صورة — احذفه إن لم تعد تحتاجه.</span>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        className="no-min-touch-size h-7"
                        disabled={deleteCaptionMutation.isPending}
                        onClick={() => deleteCaptionMutation.mutate(orphanHero.id)}
                        data-testid="button-delete-orphan-hero-caption"
                      >
                        حذف التعريف اليتيم
                      </Button>
                    </div>
                  );
                })()}
                {imageUrl && isInfographicMode && (
                  <div className="relative flex max-h-[680px] w-full justify-center overflow-y-auto rounded-xl border bg-muted/30 p-3">
                    <img
                      src={imageUrl}
                      alt="الإنفوجرافيك الكامل"
                      className="h-auto max-h-[650px] w-auto max-w-full rounded-md object-contain shadow-sm"
                      onLoad={(e) => setHeroNaturalSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
                      data-testid="img-preview"
                    />
                    {heroNaturalSize && (
                      <span
                        dir="ltr"
                        className="absolute left-2 top-2 rounded-full bg-background/90 px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
                        data-testid="text-infographic-size"
                      >
                        {heroNaturalSize.w} × {heroNaturalSize.h}
                      </span>
                    )}
                  </div>
                )}
                {imageUrl && isInfographicMode && (
                  <div className="flex justify-start">
                    <Button asChild type="button" variant="outline" size="sm" className="no-min-touch-size h-8 gap-2 rounded-full">
                      <a href={imageUrl} target="_blank" rel="noopener noreferrer" data-testid="link-infographic-full-size">
                        <Maximize2 className="h-4 w-4" />
                        عرض بالحجم الكامل
                      </a>
                    </Button>
                  </div>
                )}
                {imageUrl && !isInfographicMode && (
                  <div className="relative aspect-video w-full overflow-hidden rounded-xl border bg-muted/20">
                    <img
                      src={imageUrl}
                      alt="Preview"
                      className="h-full w-full object-cover"
                      data-testid="img-preview"
                    />
                  </div>
                )}
                {imageUrl && isOpinionAuthor && (
                  <div className="flex justify-end pt-1">
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => {
                        setImageUrl("");
                        setIsAiGeneratedImage(false);
                        setThumbnailUrl("");
                        setHeroImageMediaId(null);
                        setImageFocalPoint(null);
                      }}
                      className="gap-2"
                      data-testid="button-delete-image"
                    >
                      <X className="h-4 w-4" />
                      حذف الصورة
                    </Button>
                  </div>
                )}
                <div className={cn("space-y-3", !imageUrl && "rounded-xl border border-dashed border-border/80 bg-muted/20 p-3.5")}>
                  {!imageUrl && (!editorV2 || isInfographicMode) && (
                    <div className="flex items-center gap-2.5 text-xs text-muted-foreground">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-background border border-border/60">
                        <ImagePlus className="h-4 w-4 text-primary" />
                      </div>
                      <p className="min-w-0 flex-1 leading-relaxed">
                        {isInfographicMode
                          ? "ارفع الإنفوجرافيك الطولي كاملًا من جهازك أو اختره من المكتبة. يظهر للقارئ داخل المادة دون قص."
                          : "اختر صورة جاهزة من المكتبة أو جهازك، أو استخدم بلك توليد الصور بالذكاء الاصطناعي أدناه."}
                      </p>
                    </div>
                  )}
                  {/* صف المصادر الجاهزة (المكتبة / رفع من الجهاز / دمج شعار) — واضح بالكامل بدون قوائم مخفية */}
                  <div
                    className={cn(
                      "grid gap-2 sm:flex sm:flex-wrap sm:items-center",
                      isOpinionAuthor ? "grid-cols-1" : "grid-cols-2",
                    )}
                    data-testid="hero-image-actions"
                  >
                    {!isOpinionAuthor ? (
                      <Button
                        type="button"
                        onClick={() => setShowMediaPicker(true)}
                        className="no-min-touch-size h-9 gap-2 w-full min-w-0 px-3 text-sm sm:w-auto sm:min-w-[9.5rem]"
                        data-testid="button-choose-from-library"
                      >
                        <ImageIcon className="h-4 w-4" />
                        {imageUrl ? "تغيير الصورة" : "اختر من المكتبة"}
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant={isOpinionAuthor ? "default" : "outline"}
                      onClick={() => document.getElementById("image-upload")?.click()}
                      disabled={isUploadingImage}
                      className="no-min-touch-size h-9 gap-2 w-full min-w-0 px-3 text-sm sm:w-auto"
                      data-testid="button-upload-image"
                    >
                      {isUploadingImage ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <ImagePlus className="h-4 w-4" />
                      )}
                      {isOpinionAuthor ? (imageUrl ? "تغيير الصورة" : "رفع صورة") : "رفع من الجهاز"}
                    </Button>
                    {!isOpinionAuthor && !isInfographicMode && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setShowLogoComposer(true)}
                        disabled={isUploadingImage}
                        className="no-min-touch-size h-9 gap-2 w-full min-w-0 px-3 text-sm sm:w-auto"
                        data-testid="button-logo-composer"
                      >
                        <Frame className="h-4 w-4" />
                        أدوات الشعار
                      </Button>
                    )}
                    {!isOpinionAuthor && imageUrl && (
                      <span title={!article?.id ? "متاح بعد حفظ الخبر" : undefined} className="w-full sm:w-auto">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={handleGenerateHeroCaption}
                          disabled={!article?.id || generatingCaption}
                          className="no-min-touch-size h-9 gap-2 w-full sm:w-auto px-3 text-sm"
                          data-testid="button-ai-hero-caption"
                        >
                          {generatingCaption ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <FileText className="h-4 w-4 text-primary" />
                          )}
                          وصف وتعليق ذكي
                        </Button>
                      </span>
                    )}
                    {!editorV2 && !isOpinionAuthor && !isInfographicMode && canGenerateImages && (
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => {
                          setAutoImageOpen(true);
                          document
                            .querySelector('[data-testid="ai-image-studio-block"]')
                            ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
                        }}
                        className="no-min-touch-size h-9 gap-1.5 w-full min-w-0 px-3 text-xs font-semibold text-primary hover:bg-primary/10 sm:w-auto sm:mr-auto"
                        data-testid="button-toggle-image-tools"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        استوديو توليد الصور (AI)
                      </Button>
                    )}
                  </div>
                  {isUploadingImage && (
                    <div className="space-y-2" role="status" aria-live="polite" data-testid="hero-upload-progress">
                      <p className="text-xs text-muted-foreground">{newsImageUploadLabel(imageUploadProgress)}</p>
                      <Progress value={imageUploadProgress.percent} className="h-1.5" />
                    </div>
                  )}
                  <input
                    id="image-upload"
                    type="file"
                    accept="image/jpeg,image/jpg,image/png,image/webp,image/avif,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.avif,.heic,.heif"
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                </div>
                {/* Delete Image Button and AI Label Toggle - Show only when there's an image */}
                {imageUrl && !isOpinionAuthor && (
                  <div className="flex flex-col gap-3 mt-3">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      {editorV2 ? (
                        isAiGeneratedImage ? (
                          <span
                            className="inline-flex items-center gap-1.5 rounded-full bg-purple-100 px-2.5 py-1 text-xs font-medium text-purple-700 dark:bg-purple-900 dark:text-purple-300"
                            data-testid="badge-ai-image-fixed"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            صورة مولدة بالذكاء الاصطناعي، وتظهر عليها العلامة دائمًا
                          </span>
                        ) : (
                          <span />
                        )
                      ) : (
                      <div className="flex items-center gap-3">
                        <Switch
                          id="ai-image-toggle"
                          checked={isAiGeneratedImage}
                          onCheckedChange={(checked) => {
                            setIsAiGeneratedImage(checked);
                            toast({
                              title: checked ? "تم تفعيل علامة الذكاء الاصطناعي" : "تم إزالة علامة الذكاء الاصطناعي",
                              description: checked 
                                ? "ستظهر علامة 'صورة مولدة بالذكاء الاصطناعي' على الصورة" 
                                : "تم إزالة علامة الذكاء الاصطناعي من الصورة",
                            });
                          }}
                          data-testid="switch-ai-image"
                        />
                        <Label htmlFor="ai-image-toggle" className="text-sm cursor-pointer flex items-center gap-2">
                          <Sparkles className="h-4 w-4 text-purple-500" />
                          صورة مولدة بالذكاء الاصطناعي
                        </Label>
                        {isAiGeneratedImage && (
                          <Badge variant="secondary" className="bg-purple-100 text-purple-700 dark:bg-purple-900 dark:text-purple-300">
                            AI
                          </Badge>
                        )}
                      </div>
                      )}
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={() => {
                          const heroAsset = mediaAssets.find((a: any) => a.displayOrder === 0);
                          setImageUrl("");
                          setIsAiGeneratedImage(false);
                          setThumbnailUrl("");
                          setHeroImageMediaId(null);
                          setImageFocalPoint(null);
                          // صف التعريف (displayOrder 0) كان يبقى يتيماً في المرفقات/المكتبة.
                          if (heroAsset?.id) {
                            deleteCaptionMutation.mutate(heroAsset.id);
                          }
                          toast({
                            title: "تم حذف الصورة",
                            description: "تم حذف الصورة البارزة بنجاح",
                          });
                        }}
                        className="no-min-touch-size h-8 gap-2"
                        data-testid="button-delete-image"
                      >
                        <X className="h-4 w-4" />
                        حذف الصورة
                      </Button>
                    </div>
                    
                    {/* Image Caption Fields - Inline below image */}
                    {isNewArticle ? (
                      <div className="rounded-md border border-dashed border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-border dark:bg-muted/40 dark:text-amber-200">
                        <strong>شرح الصورة البارزة:</strong> سيظهر حقل إضافة الشرح والمصدر للصورة بعد حفظ الخبر لأول مرة (سيتم حفظه تلقائياً خلال ثوانٍ).
                      </div>
                    ) : (
                      <ImageCaptionForm
                        imageUrl={imageUrl}
                        mediaFileId={heroImageMediaId}
                        articleId={article?.id}
                        locale="ar"
                        displayOrder={0}
                        articleTitle={title}
                        articleContent={content}
                        existingCaption={mediaAssets.find((asset: any) => asset.displayOrder === 0)}
                        onSave={(data) => {
                          const existingCaption = mediaAssets.find((asset: any) => asset.displayOrder === 0);
                          if (existingCaption?.id) {
                            updateCaptionMutation.mutate({ id: existingCaption.id, data });
                          } else {
                            createCaptionMutation.mutate({ ...data, displayOrder: 0 });
                          }
                        }}
                        onDelete={(id) => deleteCaptionMutation.mutate(id)}
                      />
                    )}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* «إنفو للموقع»: العمودي + الواجهة + العنوان + النص من نص الخبر */}
            {canUseInfographics && isInfographicMode && (
              <InfographicStudioCard
                articleId={article?.id}
                title={title}
                content={content}
                disabled={isLockedByOther}
                onApply={(r) => {
                  // التصميم صوري: نوع «بياني» قديم كان سيعرض الرسوم القديمة للقارئ.
                  setInfographicType("image");
                  setImageUrl(r.infographicUrl);
                  setIsAiGeneratedImage(true);
                  setHeroImageMediaId(null);
                  setImageFocalPoint(null);
                  setInfographicBannerUrl(r.bannerUrl);
                  setIsAiGeneratedInfographicBanner(true);
                  setTitle(r.headline);
                  if (editorInstance) editorInstance.commands.setContent(r.bodyHtml);
                  setContent(r.bodyHtml);
                  toast({ title: "طُبّق الإنفوجرافيك على الخبر", description: "راجع الحقول ثم احفظ." });
                }}
              />
            )}

            {/* صورة الواجهة للإنفوجرافيك (16:9) — بجانب الإنفوجرافيك الكامل */}
            {canUseInfographics && isInfographicMode && (
              <InfographicFrontImageCard
                bannerUrl={infographicBannerUrl}
                isAiGenerated={isAiGeneratedInfographicBanner}
                isUploading={isUploadingInfographicBanner}
                isGenerating={isGeneratingInfographicBanner}
                canGenerate={!!canGenerateImages}
                hasInfographic={!!imageUrl}
                title={title}
                progress={
                  isUploadingInfographicBanner ? (
                    <div className="space-y-2" role="status" aria-live="polite" data-testid="banner-upload-progress">
                      <p className="text-xs text-muted-foreground">{newsImageUploadLabel(bannerUploadProgress)}</p>
                      <Progress value={bannerUploadProgress.percent} className="h-1.5" />
                    </div>
                  ) : null
                }
                onUploadClick={() => document.getElementById("infographic-banner-upload")?.click()}
                onCropClick={() => setShowInfographicCropDialog(true)}
                onGenerateClick={handleGenerateInfographicBanner}
                onDelete={() => {
                  setInfographicBannerUrl("");
                  setIsAiGeneratedInfographicBanner(false);
                  toast({ title: "تم حذف صورة الواجهة" });
                }}
              />
            )}
            </div>
            {canUseInfographics && isInfographicMode && (
              <input
                id="infographic-banner-upload"
                type="file"
                accept="image/jpeg,image/jpg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                onChange={handleInfographicBannerUpload}
                className="hidden"
              />
            )}

            {/* Focal Point Picker - Collapsible */}
            {imageUrl && !isOpinionAuthor && !isInfographicMode && (
              <Collapsible open={focalPointOpen} onOpenChange={setFocalPointOpen}>
                <Card>
                  <CollapsibleTrigger asChild>
                    <CardHeader className="cursor-pointer hover:bg-muted/50 transition-colors py-2.5" data-testid="collapsible-focal-point">
                      <CardTitle className="flex items-center justify-between text-sm">
                        <span className="flex items-center gap-2">
                          <Focus className="h-4 w-4 text-primary" />
                          نقطة التركيز في الصورة
                          {imageFocalPoint && (
                            <Badge variant="secondary" className="text-xs">محدد</Badge>
                          )}
                        </span>
                        <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${focalPointOpen ? 'rotate-180' : ''}`} />
                      </CardTitle>
                    </CardHeader>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <CardContent className="pt-0">
                      <ImageFocalPointPicker
                        imageUrl={imageUrl}
                        currentFocalPoint={imageFocalPoint || undefined}
                        onFocalPointChange={(point) => setImageFocalPoint(point)}
                      />
                    </CardContent>
                  </CollapsibleContent>
                </Card>
              </Collapsible>
            )}
            
            {/* بلك توليد الصور بالذكاء الاصطناعي الموحد — مطوي افتراضيًا في المحرر الجديد لإظهار مساحة الكتابة فوق الطيّة */}
            {!isOpinionAuthor && canGenerateImages && articleType !== "infographic" && (
              <EditorFoldPanel
                enabled={editorV2}
                title="توليد الصور بالذكاء الاصطناعي"
                hint="صور GPT · وصف مخصص · إنفوجرافيك · قصص مصورة"
                icon={<Sparkles className="h-4 w-4 text-primary" />}
                testId="fold-ai-image-studio"
              >
                <AutoImageGenerator
                  articleId={id}
                  title={title}
                  content={content}
                  excerpt={excerpt}
                  category={categories.find(c => c.id === categoryId)?.nameAr}
                  language="ar"
                  articleType={articleType}
                  hasImage={!!imageUrl}
                  canUseInfographics={!!canUseInfographics}
                  onOpenGptDialog={() => setShowOpenAIImageDialog(true)}
                  onOpenCustomAiDialog={() => setShowAIImageDialog(true)}
                  onOpenInfographicDialog={() => setShowInfographicDialog(true)}
                  onOpenStoryCardsDialog={() => setShowStoryCardsDialog(true)}
                  onImageGenerated={(url, altText) => {
                    setImageUrl(url);
                    setIsAiGeneratedImage(true);
                    toast({
                      title: "تم توليد الصورة بنجاح",
                      description: `${altText}`,
                    });
                  }}
                />
              </EditorFoldPanel>
            )}
            
            {/* Thumbnail Generation - Collapsible - Hidden for infographics */}
            {imageUrl && !isOpinionAuthor && articleType !== "infographic" && (
              <Collapsible open={thumbnailOpen} onOpenChange={setThumbnailOpen}>
                <Card>
                  <CollapsibleTrigger asChild>
                    <CardHeader className="cursor-pointer hover:bg-muted/50 transition-colors py-2.5" data-testid="collapsible-thumbnail">
                      <CardTitle className="flex items-center justify-between text-sm">
                        <span className="flex items-center gap-2">
                          <ImageDown className="h-4 w-4 text-primary" />
                          صورة الغلاف المصغرة
                          {thumbnailUrl && (
                            <Badge variant="secondary" className="text-xs">متوفرة</Badge>
                          )}
                        </span>
                        <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${thumbnailOpen ? 'rotate-180' : ''}`} />
                      </CardTitle>
                    </CardHeader>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <CardContent className="pt-0">
                      <ThumbnailGenerator
                        articleId={id}
                        imageUrl={imageUrl}
                        thumbnailUrl={thumbnailUrl}
                        thumbnailManuallyDeleted={thumbnailManuallyDeleted}
                        articleTitle={title}
                        articleExcerpt={excerpt}
                        onThumbnailGenerated={(url, manuallyDeleted) => {
                          setThumbnailUrl(url);
                          if (manuallyDeleted !== undefined) {
                            setThumbnailManuallyDeleted(manuallyDeleted);
                          }
                        }}
                      />
                    </CardContent>
                  </CollapsibleContent>
                </Card>
              </Collapsible>
            )}

            {!editorV2 && albumCardNode}

            </div>
            )}

            <div className="contents" data-editor-panel="content-body">
            {/* Content Editor (كاتب الرأي يكتب في WriterEditorCanvas أعلاه) */}
            {!isOpinionAuthor && (
            <Card className="order-[50] lg:order-none" id="editor-section-content">
              <CardHeader className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-primary" />
                    <span>محتوى المقال</span>
                  </CardTitle>
                  <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground tabular-nums">
                    <span className="rounded-full bg-muted px-2 py-0.5 font-medium">
                      {plainContentWords} كلمة
                    </span>
                    <span className="rounded-full bg-muted px-2 py-0.5 font-medium">
                      {plainContentLength} حرف
                    </span>
                    {estimatedReadingMinutes > 0 && (
                      <span className="hidden xs:inline-flex rounded-full bg-primary/10 text-primary px-2 py-0.5 font-medium">
                        ~{estimatedReadingMinutes} د قراءة
                      </span>
                    )}
                  </div>
                </div>
                {/* AI Studio Ribbon - 2x2 grid on mobile, inline flex on desktop */}
                {!isOpinionAuthor && canUseAIGenerate && (
                  <div className={cn("rounded-xl border border-primary/15 bg-gradient-to-l from-primary/[0.06] via-primary/[0.02] to-transparent p-2.5 space-y-2", editorV2 && "ev2-ribbon")}>
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground/85">
                        <Sparkles className="h-3.5 w-3.5 text-primary shrink-0" />
                        <span>مساعد التحرير الذكي</span>
                      </div>
                      <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center sm:justify-end gap-1.5">
                        {/* Edit + Generate Button - Rewrites content then generates metadata - requires comprehensive_edit permission */}
                        {canUseComprehensiveEdit && (
                        <div className="col-span-2 flex flex-col gap-1 sm:col-span-1 sm:w-auto">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => editAndGenerateMutation.mutate()}
                          disabled={isGeneratingAI || editAndGenerateMutation.isPending || plainContentLength < GENERATE_MIN_CHARS}
                          className="no-min-touch-size h-8 gap-1.5 w-full sm:w-auto justify-center bg-background/90 text-xs"
                          data-testid="button-edit-and-generate"
                          title="إعادة تحرير المحتوى بأسلوب صحفي احترافي ثم توليد العنوان والكلمات المفتاحية والموجز وبيانات SEO"
                        >
                          {editAndGenerateMutation.isPending ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Wand2 className="h-3.5 w-3.5 text-primary" />
                          )}
                          تحرير وتوليد شامل
                        </Button>
                        <AiGateHintLine length={plainContentLength} min={GENERATE_MIN_CHARS} testId="ai-gate-edit-generate" />
                        </div>
                        )}
                        
                        {/* محرر سبق — نظام التحرير الموحد (حرر/طور/ادمج/راجع/فحص...)؛ أُزيل من المحرر الجديد بطلب المالك */}
                        {!editorV2 && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setShowSabqAssistant(true)}
                          className="no-min-touch-size h-8 gap-1.5 w-full sm:w-auto justify-center bg-background/90 text-xs"
                          data-testid="button-sabq-assistant"
                          title="مهام التحرير الموحد وفق الدستور التحريري — المخرج مسودة لا تُطبق إلا بقرارك"
                        >
                          <NotebookPen className="h-3.5 w-3.5 text-primary" />
                          محرر سبق
                        </Button>
                        )}

                        {/* Proofread Button - Spell check only, no auto-modification */}
                        <div className="flex flex-col gap-1">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => proofreadMutation.mutate()}
                          disabled={isGeneratingAI || proofreadMutation.isPending || plainContentLength < PROOFREAD_MIN_CHARS}
                          className="no-min-touch-size h-8 gap-1.5 w-full sm:w-auto justify-center bg-background/90 text-xs"
                          data-testid="button-proofread"
                          title="تدقيق إملائي للنص — يعرض الأخطاء فقط دون تعديل المعنى"
                        >
                          {proofreadMutation.isPending ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <SpellCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          )}
                          تدقيق لغوي
                        </Button>
                        <AiGateHintLine length={plainContentLength} min={PROOFREAD_MIN_CHARS} testId="ai-gate-proofread" />
                        </div>

                        {/* All-in-One AI Button - Only generates metadata */}
                        <div className="flex flex-col gap-1">
                        <Button
                          variant="default"
                          size="sm"
                          onClick={handleGenerateAllInOne}
                          disabled={isGeneratingAI || plainContentLength < GENERATE_MIN_CHARS}
                          className="no-min-touch-size h-8 gap-1.5 w-full sm:w-auto justify-center text-xs font-semibold"
                          data-testid="button-generate-all-in-one"
                          title="توليد جميع التوليدات الذكية دفعة واحدة: العناوين، التصنيف، SEO، والموجز"
                        >
                          {generateAllInOneMutation.isPending ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5" />
                          )}
                          توليد ذكي شامل
                        </Button>
                        <AiGateHintLine length={plainContentLength} min={GENERATE_MIN_CHARS} testId="ai-gate-generate-all" />
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </CardHeader>
              <CardContent className="space-y-5">
                <RichTextEditor
                  content={content}
                  onChange={setContent}
                  placeholder="ابدأ بكتابة المقال..."
                  editorRef={setEditorInstance}
                  disabled={isLockedByOther}
                  imageUploadPurpose="article-inline"
                />
                {articleType === "weekly_photos" && (
                  <div className="border-t pt-6">
                    <WeeklyPhotosEditor
                      photos={weeklyPhotosData.photos}
                      onChange={(photos) => setWeeklyPhotosData({ photos })}
                    />
                  </div>
                )}
              </CardContent>
            </Card>
            )}

            {editorV2 && albumCardNode && (
              <div className="order-[52] lg:order-none">{albumCardNode}</div>
            )}

            {/* Excerpt */}
            {!isOpinionAuthor && <Card className="order-[55] lg:order-none">
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CardTitle>الملخص / الموجز</CardTitle>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground tabular-nums">
                      {(excerpt || "").length} حرف
                    </span>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleGenerateSummary}
                    disabled={isGeneratingAI || !content || typeof content !== 'string' || !content.trim()}
                    className="no-min-touch-size h-8 gap-1.5 text-xs"
                    data-testid="button-ai-summary"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                    توليد تلقائي
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                <Textarea
                  value={excerpt}
                  onChange={(e) => {
                    setExcerpt(e.target.value);
                    if (!metaDescription) {
                      setMetaDescription(e.target.value);
                    }
                  }}
                  placeholder="ملخص قصير يظهر كـ«الموجز» في صفحة المقال..."
                  rows={3}
                  disabled={isLockedByOther}
                  data-testid="textarea-excerpt"
                />
                <p className="text-xs text-muted-foreground">
                  عند الحفظ يُحدَّث صندوق الموجز في الصفحة العامة بنفس النص. امسح الحقل واحفظ لإخفائه.
                </p>
              </CardContent>
            </Card>}

            {/* البريد الذكي — أسفل الصفحة على الموبايل (order عالي) */}
            {articleType !== "opinion" && !isOpinionAuthor && (
              <Collapsible open={newsletterOpen} onOpenChange={setNewsletterOpen} className="order-[90] lg:order-none">
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
                    <CollapsibleTrigger asChild>
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-md text-right focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        data-testid="collapsible-newsletter-content"
                      >
                        <div>
                          <CardTitle className="flex items-center gap-2">
                            <Mail className="h-4 w-4" />
                            البريد الذكي
                          </CardTitle>
                          <p className="text-xs text-muted-foreground mt-1">
                            عنوان فرعي وملخص مخصص للنشرة الإخبارية
                          </p>
                        </div>
                        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform duration-200 ${newsletterOpen ? 'rotate-180' : ''}`} />
                      </button>
                    </CollapsibleTrigger>
                    <Button
                    variant="outline"
                    size="sm"
                    onClick={async () => {
                      if (!title || !content) {
                        toast({
                          title: "تنبيه",
                          description: "يجب إدخال العنوان والمحتوى أولاً",
                          variant: "destructive",
                        });
                        return;
                      }
                      setIsGeneratingNewsletterContent(true);
                      try {
                        // apiRequest يرفق رمز CSRF تلقائيًا — fetch الخام كان يُرفض 403
                        const data = await apiRequest("/api/smart-classification/newsletter-subtitle", {
                          method: "POST",
                          body: JSON.stringify({ title, content, excerpt }),
                        });
                        if (data.success) {
                          setNewsletterSubtitle(data.subtitle);
                          setNewsletterExcerpt(data.excerpt);
                          toast({
                            title: "تم التوليد بنجاح",
                            description: "تم إنشاء العنوان والملخص للنشرة الإخبارية",
                          });
                        } else {
                          throw new Error(data.message);
                        }
                      } catch (error: any) {
                        toast({
                          title: "خطأ",
                          description: error.message || "فشل توليد محتوى النشرة",
                          variant: "destructive",
                        });
                      } finally {
                        setIsGeneratingNewsletterContent(false);
                      }
                    }}
                    disabled={isGeneratingNewsletterContent || !title || !content}
                    data-testid="button-generate-newsletter-content"
                  >
                    {isGeneratingNewsletterContent ? (
                      <Loader2 className="h-4 w-4 animate-spin ml-2" />
                    ) : (
                      <Sparkles className="h-4 w-4 ml-2" />
                    )}
                    توليد ذكي
                    </Button>
                  </CardHeader>
                  <CollapsibleContent>
                    <CardContent className="space-y-4">
                  <div>
                    <label className="text-sm font-medium mb-2 block">العنوان الفرعي للنشرة</label>
                    <Input
                      value={newsletterSubtitle}
                      onChange={(e) => setNewsletterSubtitle(e.target.value)}
                      placeholder="عنوان جذاب للنشرة الإخبارية..."
                      maxLength={150}
                      disabled={isLockedByOther}
                      data-testid="input-newsletter-subtitle"
                    />
                    <p className="text-xs text-muted-foreground mt-1">
                      {(newsletterSubtitle || "").length}/150 حرف
                    </p>
                  </div>
                  <div>
                    <label className="text-sm font-medium mb-2 block">ملخص النشرة</label>
                    <Textarea
                      value={newsletterExcerpt}
                      onChange={(e) => setNewsletterExcerpt(e.target.value)}
                      placeholder="ملخص مختصر يظهر في النشرة..."
                      rows={3}
                      maxLength={300}
                      disabled={isLockedByOther}
                      data-testid="input-newsletter-excerpt"
                    />
                    <p className="text-xs text-muted-foreground mt-1">
                      {(newsletterExcerpt || "").length}/300 حرف
                    </p>
                  </div>
                    </CardContent>
                  </CollapsibleContent>
                </Card>
              </Collapsible>
            )}


            {/* Poll Editor — أسفل الصفحة على الموبايل */}
            {!isOpinionAuthor && canUsePolls && (
              <div className="order-[91] lg:order-none">
              <EditorFoldPanel
                enabled={editorV2}
                title="استطلاع رأي"
                hint="سؤال وخيارات تظهر للقارئ داخل الخبر"
                badge={pollData?.enabled ? "مفعّل" : null}
                testId="fold-poll"
              >
              <PollEditor 
                poll={pollData} 
                onChange={setPollData}
                articleContent={content}
                articleTitle={title}
              />
              </EditorFoldPanel>
              </div>
            )}

            {/* زر واتساب — يُدرج داخل نص الخبر (نهاية النص أو عند المؤشر) */}
            {!isOpinionAuthor && articleType !== "infographic" && (
              <div className="order-[91] lg:order-none">
                <EditorFoldPanel
                  enabled={editorV2}
                  title="زر واتساب"
                  hint="زر داخل نص الخبر يفتح محادثة واتساب"
                  badge={whatsappCta?.enabled ? "مفعّل" : null}
                  testId="fold-whatsapp"
                >
                <WhatsAppCtaEditor
                  value={whatsappCta}
                  onChange={(next) => {
                    setWhatsappCta(next);
                    // إيقاف الخاصية → احذف الكتلة من داخل النص
                    if (!next?.enabled && editorInstance) {
                      editorInstance.chain().focus().clearWhatsAppCta().run();
                    }
                  }}
                  disabled={isLockedByOther}
                  onPlaceInContent={(cta, where) => {
                    if (!editorInstance) return false;
                    if (where === "end") {
                      return editorInstance.commands.setWhatsAppCtaAtEnd({
                        phone: cta.phone,
                        phrase: cta.phrase,
                        message: cta.message,
                      });
                    }
                    return editorInstance
                      .chain()
                      .focus()
                      .setWhatsAppCta({
                        phone: cta.phone,
                        phrase: cta.phrase,
                        message: cta.message,
                      })
                      .run();
                  }}
                />
                </EditorFoldPanel>
              </div>
            )}

            {/* Smart Links Panel - Collapsible - Hidden for infographics */}
            {!isOpinionAuthor && canUseSmartLinks && articleType !== "infographic" && (
              <Collapsible open={smartLinksOpen} onOpenChange={setSmartLinksOpen} className="order-[92] lg:order-none">
                <Card>
                  <CollapsibleTrigger asChild>
                    <CardHeader className="cursor-pointer hover:bg-muted/50 transition-colors" data-testid="collapsible-smart-links">
                      <CardTitle className="flex items-center justify-between text-base">
                        <span className="flex items-center gap-2">
                          <Link2 className="h-4 w-4" />
                          الروابط الذكية
                        </span>
                        <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${smartLinksOpen ? 'rotate-180' : ''}`} />
                      </CardTitle>
                    </CardHeader>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <CardContent className="pt-0">
                      <div className="h-[min(320px,50vh)] sm:h-[420px] lg:h-[500px]" data-testid="smart-links-container">
                        <SmartLinksPanel
                          articleContent={content}
                          articleId={isNewArticle ? undefined : id}
                          onAddLink={handleAddLink}
                        />
                      </div>
                    </CardContent>
                  </CollapsibleContent>
                </Card>
              </Collapsible>
            )}

            {/* جملة المقال + «أوافق / لا أوافق» — لمقالات الرأي فقط، بحفظ مستقل */}
            {articleType === "opinion" && (
              <OpinionExtrasEditorPanel articleId={id} content={content} className="order-[92] lg:order-none" />
            )}

            {/* Article Timeline - Collapsible - Only shown when editing existing articles */}
            {!isOpinionAuthor && !isNewArticle && id && (
              <Collapsible open={timelineOpen} onOpenChange={setTimelineOpen} className="order-[93] lg:order-none">
                <Card>
                  <CollapsibleTrigger asChild>
                    <CardHeader className="cursor-pointer hover:bg-muted/50 transition-colors" data-testid="collapsible-timeline">
                      <CardTitle className="flex items-center justify-between text-base">
                        <span className="flex items-center gap-2">
                          <Clock className="h-4 w-4" />
                          السجل الزمني
                        </span>
                        <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${timelineOpen ? 'rotate-180' : ''}`} />
                      </CardTitle>
                    </CardHeader>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <CardContent className="pt-0">
                      <ArticleTimeline articleId={id} canRestore={canRestoreVersions} canSeeSmartEditRuns={Boolean(user?.permissions?.includes("*"))} />
                    </CardContent>
                  </CollapsibleContent>
                </Card>
              </Collapsible>
            )}
            </div>


          </div>

          {isOpinionAuthor && (
            <WriterSubmitRail
              items={writerReadinessItems}
              onPickDay={() => setShowDayGate(true)}
              note={writerNoteCard}
            />
          )}

          {/* Settings Sidebar — contents على الموبايل لدمج الترتيب مع المحتوى.
              لا نستخدم sticky+max-h هنا: كانت تقصّ أسفل السايدبار (SEO/الكلمات)
              داخل منطقة التمرير للداشبورد ولا يمكن الوصول لآخر الحقول. */}
          {!isOpinionAuthor && <div
            className="contents lg:col-span-4 lg:flex lg:flex-col lg:gap-5"
            data-editor-panel="publish"
          >
            <div
              className="order-[10] rounded-xl border border-border/70 bg-card p-3.5 shadow-sm lg:order-none"
              data-testid="publish-readiness"
              id="editor-section-readiness"
            >
              {editorV2 ? (
                <div data-testid="ev2-readiness">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[14px] font-bold">قبل النشر</p>
                    <span className="flex items-center gap-2 text-[12px] text-muted-foreground tabular-nums">
                      {readinessReady} من {readinessTotal}
                      {hibrHidden && (
                        <button
                          type="button"
                          onClick={() => setHibrHidden(false)}
                          className="no-min-touch-size font-semibold text-[#0B6FA8] underline underline-offset-2"
                          data-testid="button-show-hibr"
                        >
                          أظهر حِبر
                        </button>
                      )}
                    </span>
                  </div>
                  <div className="ev2-bar" aria-hidden>
                    <i style={{ width: `${Math.round((readinessReady / Math.max(1, readinessTotal)) * 100)}%` }} />
                  </div>
                  <ul className="ev2-chk">
                    {publishReadiness.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => scrollToEditorSection(item.targetId)}
                          className={cn("no-min-touch-size", item.ok ? "y" : "w")}
                          data-testid={`readiness-chip-${item.id}`}
                        >
                          <i aria-hidden>{item.ok ? "✓" : "!"}</i>
                          {item.label}
                        </button>
                      </li>
                    ))}
                    <li>
                      <button
                        type="button"
                        onClick={() => scrollToEditorSection("editor-section-content")}
                        className={cn("no-min-touch-size", hibrBannedWords.length === 0 ? "y" : "w")}
                        data-testid="readiness-chip-banned"
                      >
                        <i aria-hidden>{hibrBannedWords.length === 0 ? "✓" : "!"}</i>
                        {hibrBannedWords.length === 0 ? "لا عبارات ممنوعة" : `عبارة ممنوعة: «${hibrBannedWords[0]}»`}
                      </button>
                    </li>
                  </ul>
                </div>
              ) : (<>
              <div className="flex items-center gap-3">
                <div
                  className="relative flex h-11 w-11 shrink-0 items-center justify-center"
                  aria-hidden
                >
                  <svg viewBox="0 0 36 36" className="h-11 w-11 -rotate-90">
                    <circle
                      cx="18"
                      cy="18"
                      r="15.5"
                      fill="none"
                      className="stroke-muted"
                      strokeWidth="3"
                    />
                    <circle
                      cx="18"
                      cy="18"
                      r="15.5"
                      fill="none"
                      className={cn(
                        "transition-[stroke-dashoffset] duration-500",
                        readinessReady === readinessTotal ? "stroke-emerald-500" : "stroke-primary",
                      )}
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeDasharray={`${2 * Math.PI * 15.5}`}
                      strokeDashoffset={`${2 * Math.PI * 15.5 * (1 - readinessReady / readinessTotal)}`}
                    />
                  </svg>
                  <span className="absolute text-[11px] font-bold tabular-nums">
                    {readinessReady}/{readinessTotal}
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold tracking-tight">جاهزية النشر</p>
                    {editorV2 && hibrHidden ? (
                      <button
                        type="button"
                        onClick={() => setHibrHidden(false)}
                        className="no-min-touch-size text-[11px] font-semibold text-primary underline underline-offset-2"
                        data-testid="button-show-hibr"
                      >
                        أظهر حِبر
                      </button>
                    ) : (
                      <span className="text-[11px] text-muted-foreground">اضغط للانتقال</span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {readinessReady === readinessTotal
                      ? "كل العناصر الأساسية مكتملة وجاهزة للنشر"
                      : `يتبقى ${readinessTotal - readinessReady} عناصر لإكمال المسار التحريري`}
                  </p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {publishReadiness.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => scrollToEditorSection(item.targetId)}
                    className={cn(
                      "no-min-touch-size inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors",
                      item.ok
                        ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300"
                        : "border-border/70 bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                    data-testid={`readiness-chip-${item.id}`}
                  >
                    {item.ok ? (
                      <Check className="h-3 w-3" />
                    ) : (
                      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-50" />
                    )}
                    {item.label}
                  </button>
                ))}
              </div>
              </>)}
            </div>

            {/* Unified Classification, Content Type & Reporter/Author Card */}
            <Card
              id="editor-section-category"
              className="order-[60] scroll-mt-20 border-border/80 shadow-sm lg:order-none"
            >
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <Hash className="h-4 w-4 text-primary" />
                    التصنيف وبيانات المادة
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => autoClassifyMutation.mutate()}
                    disabled={isClassifying || !title || !content}
                    title={!title || !content ? "يجب إدخال العنوان والمحتوى أولاً" : "تصنيف ذكي بالذكاء الاصطناعي"}
                    className="no-min-touch-size h-7 px-2 text-xs gap-1 text-primary hover:text-primary hover:bg-primary/10"
                    data-testid="button-auto-classify"
                  >
                    <Sparkles className={`h-3.5 w-3.5 ${isClassifying ? 'text-muted-foreground animate-pulse' : 'text-primary'}`} />
                    <span>{isClassifying ? 'جاري التصنيف...' : 'تصنيف ذكي'}</span>
                  </Button>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Category Field */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-muted-foreground">التصنيف الرئيسي *</Label>
                  {isCategoriesLoading ? (
                    <div className="flex items-center gap-2 h-9 px-3 border rounded-md text-sm text-muted-foreground" data-testid="select-category-loading">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>جاري تحميل التصنيفات...</span>
                    </div>
                  ) : (
                    <Select key={categories.length} value={categoryId} onValueChange={setCategoryId}>
                      <SelectTrigger data-testid="select-category">
                        <SelectValue placeholder="اختر تصنيف" />
                      </SelectTrigger>
                      <SelectContent>
                        {categories.map((category) => (
                          <SelectItem key={category.id} value={category.id}>
                            {category.icon && <span className="ml-2">{category.icon}</span>}
                            {category.nameAr}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>

                {/* Article Type - Hidden for opinion authors and users without content type permission */}
                {!isOpinionAuthor && !isOpinionAndReporter && canUseContentTypeSelector && (
                  <div className="space-y-3 pt-3 border-t border-border/60">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-muted-foreground">نوع المحتوى</Label>
                      <Select 
                        value={isInfographic ? previousArticleType : articleType} 
                        onValueChange={(value: any) => {
                          setArticleType(value);
                          setPreviousArticleType(value);
                        }}
                        disabled={isInfographic}
                      >
                        <SelectTrigger data-testid="select-article-type">
                          <SelectValue placeholder="اختر نوع المحتوى" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="news">خبر</SelectItem>
                          <SelectItem value="opinion">مقال رأي</SelectItem>
                          <SelectItem value="analysis">تحليل</SelectItem>
                          <SelectItem value="column">عمود</SelectItem>
                          <SelectItem value="weekly_photos">صور</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Infographic Toggle */}
                    {canUseInfographics && (
                      <div className="flex items-center justify-between p-2.5 bg-muted/40 rounded-lg border border-border/60">
                        <div className="flex items-center gap-2">
                          <BarChart3 className="h-4 w-4 text-primary shrink-0" />
                          <Label htmlFor="infographic-toggle" className="cursor-pointer">
                            <div className="text-xs font-semibold">إنفوجرافيك</div>
                            <div className="text-[11px] text-muted-foreground">
                              تصنيف المحتوى كإنفوجرافيك مصور أو بياني
                            </div>
                          </Label>
                        </div>
                        <Switch
                          id="infographic-toggle"
                          checked={isInfographic}
                          onCheckedChange={(checked) => {
                            if (checked) {
                              if (articleType !== "infographic") {
                                setPreviousArticleType(articleType as "news" | "opinion" | "analysis" | "column");
                              }
                              setArticleType("infographic");
                            } else {
                              setArticleType(previousArticleType);
                            }
                            setIsInfographic(checked);
                          }}
                          data-testid="switch-infographic"
                        />
                      </div>
                    )}

                    {/* Infographic Type Selection - shown when isInfographic is true */}
                    {canUseInfographics && isInfographic && (
                      <div className="space-y-2 pt-2">
                        <Label className="text-xs font-semibold text-muted-foreground">نوع الإنفوجرافيك</Label>
                        <RadioGroup 
                          value={infographicType} 
                          onValueChange={(value: "image" | "data") => setInfographicType(value)}
                          className="grid grid-cols-2 gap-2"
                        >
                          <div className="flex items-center space-x-2 space-x-reverse rounded-lg border border-border/60 p-2">
                            <RadioGroupItem value="image" id="infographic-image" data-testid="radio-infographic-image" />
                            <Label htmlFor="infographic-image" className="cursor-pointer">
                              <div className="text-xs font-medium">صوري</div>
                              <div className="text-[10px] text-muted-foreground">صورة كاملة</div>
                            </Label>
                          </div>
                          <div className="flex items-center space-x-2 space-x-reverse rounded-lg border border-border/60 p-2">
                            <RadioGroupItem value="data" id="infographic-data" data-testid="radio-infographic-data" />
                            <Label htmlFor="infographic-data" className="cursor-pointer">
                              <div className="text-xs font-medium">بياني</div>
                              <div className="text-[10px] text-muted-foreground">رسوم تفاعلية</div>
                            </Label>
                          </div>
                        </RadioGroup>
                        <div className="divide-y divide-border/60 rounded-lg border border-border/60 px-2.5" data-testid="infographic-readiness">
                          {[
                            { label: "العنوان", ok: !!title.trim(), okText: "مكتمل", missing: "اكتب العنوان" },
                            { label: "الإنفوجرافيك الكامل", ok: !!imageUrl, okText: "مرفوع", missing: "ارفعه" },
                            { label: "صورة الواجهة", ok: !!infographicBannerUrl, okText: "مرفوعة", missing: "ناقصة" },
                          ].map((row) => (
                            <div key={row.label} className="flex items-center justify-between py-2 text-xs">
                              <span>{row.label}</span>
                              <span className={row.ok ? "font-semibold text-emerald-700" : "font-semibold text-amber-700"}>
                                {row.ok ? row.okText : row.missing}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Reporter / Opinion Author Field */}
                <div className="space-y-1.5 pt-3 border-t border-border/60">
                  {articleType !== "opinion" ? (
                    <>
                      {publisherChoices && (
                        <div className="pb-3">
                          <PublisherOnBehalfField
                            choices={publisherChoices}
                            value={onBehalfPublisherId ?? null}
                            onChange={setOnBehalfPublisherId}
                            locked={article?.status === "published" && !publisherChoices.canChangeAfterPublish}
                            publishedPublisherId={article?.status === "published" ? ((article as { publisherId?: string | null }).publisherId ?? null) : undefined}
                          />
                        </div>
                      )}
                      <Label className="text-xs font-semibold text-muted-foreground">المراسل</Label>
                      {publisherChoices && onBehalfPublisherId ? (
                        <div className="flex items-center justify-between rounded-md bg-muted px-3 py-2 text-sm font-medium" data-testid="reporter-locked-sabq">
                          <span>صحيفة سبق</span>
                          <span className="text-xs text-muted-foreground">خبر ناشر</span>
                        </div>
                      ) : (
                        <ReporterSelect
                          value={reporterId}
                          onChange={setReporterId}
                        />
                      )}
                    </>
                  ) : (
                    <>
                      <Label className="text-xs font-semibold text-muted-foreground">كاتب المقال (يظهر للقارئ)</Label>
                      {isOpinionAuthor ? (
                        <div className="flex items-center gap-2 p-2 bg-muted rounded-md">
                          <span className="text-sm font-medium">{user?.firstName && user?.lastName ? `${user.firstName} ${user.lastName}` : user?.email || 'كاتب المقال'}</span>
                        </div>
                      ) : (
                        <OpinionAuthorSelect
                          value={opinionAuthorId}
                          onChange={setOpinionAuthorId}
                        />
                      )}
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
            
            {/* Data Infographic Editor - shown when infographic type is 'data' - hidden for opinion authors */}
            {!isOpinionAuthor && canUseInfographics && isInfographic && infographicType === "data" && (
              <Card className="order-[61] lg:order-none">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <BarChart3 className="h-4 w-4 text-primary" />
                    محرر الإنفوجرافيك البياني
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <InfographicDataEditor
                    value={infographicData}
                    onChange={setInfographicData}
                    disabled={saveArticleMutation.isPending}
                  />
                </CardContent>
              </Card>
            )}

            <PublishFirstPanel
              articleId={id}
              status={status}
              riskLabel={riskLabel}
              onRiskLabel={setRiskLabel}
              updateReason={updateReason}
              onUpdateReason={setUpdateReason}
              canRollback={canRollbackRevisions}
            />

            {/* Unified Publishing & News Display Options Card */}
            <Card className="order-[64] border-border/80 shadow-sm lg:order-none">
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-primary" />
                  النشر وخيارات الظهور
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {canPublish ? (
                  <>
                    {canSchedule && (
                      <>
                        <div className="flex items-center justify-between rounded-lg border border-border/60 bg-muted/30 px-3 py-2">
                          <Label htmlFor="publish-type" className="text-xs font-semibold cursor-pointer">
                            نشر مجدول
                          </Label>
                          <Switch
                            id="publish-type"
                            checked={publishType === "scheduled"}
                            onCheckedChange={(checked) => setPublishType(checked ? "scheduled" : "instant")}
                          />
                        </div>

                        {articleType === "opinion" && writerSlotData?.suggestion && (
                          <p className="text-xs text-muted-foreground">
                            اليوم المخصص للكاتب:{" "}
                            <b className="text-foreground">
                              {["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"][writerSlotData.suggestion.weekday]}{" "}
                              — {writerSlotData.suggestion.publishTime}
                            </b>
                          </p>
                        )}

                        {publishType === "scheduled" && (
                          <div className="space-y-1.5">
                            <Label className="text-xs">التاريخ والوقت</Label>
                            <DatePicker
                              selected={scheduledAt ? new Date(scheduledAt) : null}
                              onChange={(date: Date | null) => {
                                if (date) {
                                  const year = date.getFullYear();
                                  const month = String(date.getMonth() + 1).padStart(2, '0');
                                  const day = String(date.getDate()).padStart(2, '0');
                                  const hours = String(date.getHours()).padStart(2, '0');
                                  const minutes = String(date.getMinutes()).padStart(2, '0');
                                  setScheduledAt(`${year}-${month}-${day}T${hours}:${minutes}`);
                                } else {
                                  setScheduledAt("");
                                }
                              }}
                              showTimeSelect
                              timeFormat="HH:mm"
                              timeIntervals={15}
                              dateFormat="dd/MM/yyyy - HH:mm"
                              locale="ar"
                              placeholderText="اختر التاريخ والوقت"
                              minDate={new Date()}
                              className="w-full px-3 py-2 border border-input rounded-md bg-background text-foreground text-right text-sm"
                              calendarClassName="!font-sans"
                              wrapperClassName="w-full"
                              popperPlacement="bottom-end"
                              data-testid="input-scheduled-at"
                            />
                          </div>
                        )}
                      </>
                    )}

                    {(!canSchedule || publishType === "instant") && (
                      <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                        <AlertCircle className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        سيتم النشر فوراً عند الاعتماد
                      </div>
                    )}

                    {/* Republish Switch - Only show when editing a published article */}
                    {!isNewArticle && article?.status === "published" && (
                      <div className="space-y-1.5 pt-3 border-t border-border/60">
                        <div className="flex items-center justify-between">
                          <Label htmlFor="republish" className="text-xs font-medium cursor-pointer">
                            إعادة النشر بالتوقيت الحالي
                          </Label>
                          <Switch
                            id="republish"
                            checked={republish}
                            onCheckedChange={setRepublish}
                            data-testid="switch-republish"
                          />
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          عند التفعيل، سيتم تحديث وقت النشر وسيظهر المقال في أعلى القائمة
                        </p>
                      </div>
                    )}

                    {/* Custom Publish Date - Only for admins to backdate articles */}
                    {canBackdateArticles && (
                      <div className="space-y-2 pt-3 border-t border-border/60">
                        <Label className="flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                          <Calendar className="h-3.5 w-3.5" />
                          تاريخ نشر مخصص (قديم)
                        </Label>
                        <DatePicker
                          selected={customPublishedAt ? new Date(customPublishedAt) : null}
                          onChange={(date: Date | null) => {
                            if (date) {
                              const year = date.getFullYear();
                              const month = String(date.getMonth() + 1).padStart(2, '0');
                              const day = String(date.getDate()).padStart(2, '0');
                              const hours = String(date.getHours()).padStart(2, '0');
                              const minutes = String(date.getMinutes()).padStart(2, '0');
                              setCustomPublishedAt(`${year}-${month}-${day}T${hours}:${minutes}`);
                              setRepublish(false);
                            } else {
                              setCustomPublishedAt("");
                            }
                          }}
                          showTimeSelect
                          timeFormat="HH:mm"
                          timeIntervals={15}
                          dateFormat="dd/MM/yyyy - HH:mm"
                          locale="ar"
                          placeholderText="اختر تاريخ قديم للنشر"
                          maxDate={new Date()}
                          className="w-full px-3 py-2 border border-input rounded-md bg-background text-foreground text-right text-sm"
                          calendarClassName="!font-sans"
                          wrapperClassName="w-full"
                          popperPlacement="bottom-end"
                          data-testid="input-custom-published-at"
                        />
                        {customPublishedAt && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setCustomPublishedAt("")}
                            className="no-min-touch-size h-7 text-xs text-muted-foreground"
                            data-testid="button-clear-custom-date"
                          >
                            مسح التاريخ المخصص
                          </Button>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-xs text-muted-foreground space-y-1.5">
                    <div className="flex items-center gap-2 font-medium text-foreground">
                      <AlertCircle className="h-4 w-4 text-amber-500" />
                      <span>سيتم إرسال المقال للمراجعة</span>
                    </div>
                    <p>
                      المقال سيُحفظ كمسودة وسيراجعه المحرر قبل النشر
                    </p>
                  </div>
                )}

                {/* News Type & Display Options — integrated cleanly inside Publish card */}
                {articleType !== "opinion" && canUseNewsType && (
                  <div className="space-y-3 pt-3 border-t border-border/60">
                    <Label className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                      <Zap className="h-3.5 w-3.5 text-primary" />
                      نوع الخبر والظهور
                    </Label>
                    <RadioGroup
                      value={newsType}
                      onValueChange={(value: any) => setNewsType(value)}
                      className="grid grid-cols-2 gap-2"
                    >
                      <Label
                        htmlFor="regular"
                        className={cn(
                          "flex items-center gap-2 rounded-lg border p-2.5 cursor-pointer transition-colors text-xs font-medium",
                          newsType === "regular"
                            ? "border-primary bg-primary/5 text-foreground"
                            : "border-border/60 bg-background text-muted-foreground hover:bg-muted/40"
                        )}
                      >
                        <RadioGroupItem value="regular" id="regular" />
                        <span>خبر عادي</span>
                      </Label>
                      <Label
                        htmlFor="breaking"
                        className={cn(
                          "flex items-center gap-2 rounded-lg border p-2.5 cursor-pointer transition-colors text-xs font-medium",
                          newsType === "breaking"
                            ? "border-destructive/60 bg-destructive/10 text-destructive"
                            : "border-border/60 bg-background text-muted-foreground hover:bg-muted/40"
                        )}
                      >
                        <RadioGroupItem value="breaking" id="breaking" />
                        <Zap className="h-3.5 w-3.5 shrink-0" />
                        <span>خبر عاجل</span>
                      </Label>
                    </RadioGroup>
                    <p
                      className="text-[11px] text-muted-foreground leading-relaxed"
                      data-testid="text-breaking-exclusivity-note"
                    >
                      خبر عاجل واحد فقط في كل مرة — تفعيل «خبر عاجل» يلغي العاجل تلقائياً عن الخبر السابق.
                    </p>

                    <div className="space-y-2 pt-1">
                      {/* Featured Article Checkbox */}
                      <div className="flex items-center space-x-2 space-x-reverse rounded-lg border border-border/60 bg-muted/20 p-2.5">
                        <Checkbox 
                          id="isFeatured"
                          checked={isFeatured}
                          onCheckedChange={(checked) => {
                            featuredTouchedRef.current = true;
                            setIsFeatured(checked === true);
                          }}
                          data-testid="checkbox-is-featured"
                        />
                        <Label htmlFor="isFeatured" className="flex items-center gap-2 cursor-pointer text-xs flex-1">
                          <Star className="h-3.5 w-3.5 text-yellow-500 shrink-0" />
                          <div>
                            <div className="font-semibold">خبر مميز</div>
                            <div className="text-[11px] text-muted-foreground">
                              يظهر في قسم الأخبار المميزة
                            </div>
                          </div>
                        </Label>
                      </div>

                      {/* Reading / Sabq Long-form Read Checkbox */}
                      <div className="flex items-center space-x-2 space-x-reverse rounded-lg border border-border/60 bg-muted/20 p-2.5">
                        <Checkbox 
                          id="isReading"
                          checked={isReading}
                          onCheckedChange={(checked) => setIsReading(checked as boolean)}
                          data-testid="checkbox-is-reading"
                        />
                        <Label htmlFor="isReading" className="flex items-center gap-2 cursor-pointer text-xs flex-1">
                          <BookOpen className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <div>
                            <div className="font-semibold">قراءة من سبق</div>
                            <div className="text-[11px] text-muted-foreground">
                              تمييز المادة بوسم «قراءة» أعلى الخبر وفي البطاقات
                            </div>
                          </div>
                        </Label>
                      </div>

                      {/* Hide from Homepage Option */}
                      {canHideFromHomepage && (
                        <div className="flex items-center space-x-2 space-x-reverse rounded-lg border border-border/60 bg-muted/20 p-2.5">
                          <Checkbox 
                            id="hideFromHomepage"
                            checked={hideFromHomepage}
                            onCheckedChange={(checked) => setHideFromHomepage(checked as boolean)}
                            data-testid="checkbox-hide-from-homepage"
                          />
                          <Label htmlFor="hideFromHomepage" className="flex items-center gap-2 cursor-pointer text-xs flex-1">
                            <EyeOff className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                            <div>
                              <div className="font-semibold">إخفاء من الواجهة الرئيسية</div>
                              <div className="text-[11px] text-muted-foreground">
                                ينشر عبر الرابط دون الظهور في الرئيسية أو لحظة بلحظة
                              </div>
                            </div>
                          </Label>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Video Template - Compact toggle card when disabled */}
            {!isOpinionAuthor && (
              <Card className="order-[70] border-border/80 shadow-sm lg:order-none">
                <CardContent className="p-4 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <Label htmlFor="isVideoTemplate" className="flex items-center gap-2.5 cursor-pointer text-sm">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Play className="h-4 w-4" />
                      </span>
                      <div>
                        <div className="font-semibold text-sm">قالب فيديو</div>
                        <div className="text-xs text-muted-foreground">
                          عرض فيديو بدلاً من الصورة الرئيسية
                        </div>
                      </div>
                    </Label>
                    <Checkbox 
                      id="isVideoTemplate"
                      checked={isVideoTemplate}
                      onCheckedChange={(checked) => setIsVideoTemplate(checked as boolean)}
                      data-testid="checkbox-video-template"
                    />
                  </div>
                  
                  {isVideoTemplate && (
                    <div className="space-y-3 pt-3 border-t border-border/60">
                      <RadioGroup
                        value={videoSourceType}
                        onValueChange={(value: "url" | "upload") => setVideoSourceType(value)}
                        className="flex gap-4"
                      >
                        <div className="flex items-center space-x-2 space-x-reverse">
                          <RadioGroupItem value="url" id="video-source-url" data-testid="radio-video-url" />
                          <Label htmlFor="video-source-url" className="text-sm cursor-pointer">رابط خارجي</Label>
                        </div>
                        <div className="flex items-center space-x-2 space-x-reverse">
                          <RadioGroupItem value="upload" id="video-source-upload" data-testid="radio-video-upload" />
                          <Label htmlFor="video-source-upload" className="text-sm cursor-pointer">رفع فيديو</Label>
                        </div>
                      </RadioGroup>

                      {videoSourceType === "url" ? (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <Label htmlFor="videoUrl" className="text-sm">رابط الفيديو</Label>
                            {videoUrl && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={isResolvingVideo}
                                onClick={async () => {
                                  if (!videoUrl.trim()) return;
                                  setIsResolvingVideo(true);
                                  try {
                                    const csrfToken = getCsrfToken();
                                    const res = await fetch(apiUrl('/api/video/resolve'), {
                                      method: 'POST',
                                      headers: {
                                        'Content-Type': 'application/json',
                                        ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
                                      },
                                      credentials: 'include',
                                      body: JSON.stringify({ url: videoUrl.trim() }),
                                    });
                                    if (res.ok) {
                                      const data = await res.json();
                                      if (data.thumbnailUrl) {
                                        setVideoThumbnailUrl(data.thumbnailUrl);
                                      }
                                      toast({
                                        title: "تم التعرف على الفيديو بنجاح",
                                        description: data.platform === 'twitter' 
                                          ? "تم استخراج فيديو وصورة منصة X بنجاح" 
                                          : "تم استخراج معلومات الفيديو بنجاح",
                                      });
                                    } else {
                                      toast({
                                        title: "تنبيه",
                                        description: "تعذر استخراج معلومات إضافية عن الفيديو",
                                      });
                                    }
                                  } catch (err: any) {
                                    console.error('[ArticleEditor] Resolve video err:', err);
                                  } finally {
                                    setIsResolvingVideo(false);
                                  }
                                }}
                                className="no-min-touch-size h-7 text-xs gap-1 text-primary hover:text-primary"
                              >
                                {isResolvingVideo ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Sparkles className="h-3 w-3" />
                                )}
                                <span>جلب معلومات وصورة الفيديو</span>
                              </Button>
                            )}
                          </div>
                          <Input
                            id="videoUrl"
                            value={videoUrl}
                            onChange={(e) => setVideoUrl(e.target.value)}
                            placeholder="رابط YouTube أو Dailymotion أو منصة X (تويتر) أو رابط مباشر"
                            className="text-sm"
                            dir="ltr"
                            data-testid="input-video-url"
                          />
                          <p className="text-xs text-muted-foreground">
                            يدعم: YouTube, Dailymotion, منصة X (تويتر), أو رابط مباشر (mp4)
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <Label className="text-sm">رفع ملف فيديو</Label>
                          <div className="flex items-center gap-2">
                            <Input
                              type="file"
                              accept="video/mp4,video/webm,video/quicktime"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                if (file.size > 100 * 1024 * 1024) {
                                  toast({ title: "خطأ", description: "حجم الملف كبير جداً. الحد الأقصى 100MB", variant: "destructive" });
                                  return;
                                }
                                setIsUploadingVideo(true);
                                try {
                                  const formData = new FormData();
                                  formData.append('file', file);
                                  const csrfToken = getCsrfToken();
                                  const response = await fetch(apiUrl('/api/upload/video'), {
                                    method: 'POST', 
                                    body: formData, 
                                    credentials: 'include',
                                    headers: csrfToken ? { 'X-CSRF-Token': csrfToken } : {}
                                  });
                                  if (!response.ok) {
                                    const error = await response.json();
                                    throw new Error(error.message || 'فشل رفع الفيديو');
                                  }
                                  const data = await response.json();
                                  setVideoUrl(data.url);
                                  toast({ title: "نجاح", description: "تم رفع الفيديو بنجاح" });
                                } catch (error: any) {
                                  toast({ title: "خطأ", description: error.message || "فشل رفع الفيديو", variant: "destructive" });
                                } finally {
                                  setIsUploadingVideo(false);
                                }
                              }}
                              disabled={isUploadingVideo}
                              className="text-sm"
                              data-testid="input-video-file"
                            />
                            {isUploadingVideo && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
                          </div>
                          <p className="text-xs text-muted-foreground">الأنواع المسموحة: MP4, WebM, MOV (الحد الأقصى: 100MB)</p>
                          {videoUrl && videoSourceType === "upload" && (
                            <div className="flex items-center gap-2 text-xs text-green-600">
                              <CheckCircle2 className="h-3 w-3" />
                              <span>تم رفع الفيديو</span>
                            </div>
                          )}
                        </div>
                      )}
                      
                      <div className="space-y-3">
                        <Label className="text-sm font-medium">صورة مصغرة للفيديو</Label>
                        <RadioGroup 
                          value={
                            videoThumbnailUrl === "" ? "auto" : 
                            videoThumbnailUrl === imageUrl && imageUrl ? "article" : 
                            "custom"
                          }
                          onValueChange={(value) => {
                            if (value === "auto") {
                              setVideoThumbnailUrl("");
                            } else if (value === "article" && imageUrl) {
                              setVideoThumbnailUrl(imageUrl);
                            }
                          }}
                          className="flex flex-wrap gap-3"
                        >
                          <div className="flex items-center gap-1.5">
                            <RadioGroupItem value="auto" id="thumb-auto" data-testid="radio-thumb-auto" />
                            <Label htmlFor="thumb-auto" className="text-xs cursor-pointer">
                              تلقائي (YouTube/Dailymotion/منصة X)
                            </Label>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <RadioGroupItem value="article" id="thumb-article" disabled={!imageUrl} data-testid="radio-thumb-article" />
                            <Label htmlFor="thumb-article" className={`text-xs cursor-pointer ${!imageUrl ? 'text-muted-foreground' : ''}`}>
                              صورة المقال
                            </Label>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <RadioGroupItem value="custom" id="thumb-custom" data-testid="radio-thumb-custom" />
                            <Label htmlFor="thumb-custom" className="text-xs cursor-pointer">مخصص</Label>
                          </div>
                        </RadioGroup>
                        
                        {(videoThumbnailUrl !== "" && videoThumbnailUrl !== imageUrl) && (
                          <div className="space-y-2 pt-2 border-t">
                            <div className="flex gap-2">
                              <Input
                                id="videoThumbnailUrl"
                                value={videoThumbnailUrl}
                                onChange={(e) => setVideoThumbnailUrl(e.target.value)}
                                placeholder="رابط الصورة المصغرة"
                                className="text-sm flex-1"
                                dir="ltr"
                                data-testid="input-video-thumbnail"
                              />
                              <div className="relative">
                                <Input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp,image/gif"
                                  className="absolute inset-0 opacity-0 cursor-pointer"
                                  onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    if (!file) return;
                                    if (file.size > 5 * 1024 * 1024) {
                                      toast({ title: "خطأ", description: "حجم الصورة كبير جداً. الحد الأقصى 5MB", variant: "destructive" });
                                      return;
                                    }
                                    try {
                                      const formData = new FormData();
                                      formData.append('file', file);
                                      const response = await fetch(apiUrl('/api/upload/image'), { method: 'POST', body: formData, credentials: 'include' });
                                      if (!response.ok) {
                                        const error = await response.json();
                                        throw new Error(error.message || 'فشل رفع الصورة');
                                      }
                                      const data = await response.json();
                                      setVideoThumbnailUrl(data.url);
                                      toast({ title: "نجاح", description: "تم رفع الصورة المصغرة بنجاح" });
                                    } catch (error: any) {
                                      toast({ title: "خطأ", description: error.message || "فشل رفع الصورة", variant: "destructive" });
                                    }
                                  }}
                                  data-testid="input-video-thumbnail-file"
                                />
                                <Button type="button" variant="outline" size="sm" className="gap-1">
                                  <Upload className="h-3.5 w-3.5" />
                                  رفع
                                </Button>
                              </div>
                            </div>
                            {videoThumbnailUrl && (
                              <div className="relative rounded-md overflow-hidden border bg-muted aspect-video max-w-[200px]">
                                <img 
                                  src={videoThumbnailUrl} 
                                  alt="معاينة الصورة المصغرة" 
                                  className="w-full h-full object-cover"
                                  onError={(e) => {
                                    (e.target as HTMLImageElement).style.display = 'none';
                                  }}
                                />
                                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                                  <div className="w-8 h-8 rounded-full bg-primary/80 flex items-center justify-center">
                                    <Play className="h-4 w-4 text-primary-foreground fill-current mr-[-1px]" />
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                        
                        <p className="text-xs text-muted-foreground">
                          {videoThumbnailUrl === "" 
                            ? "سيتم جلب الصورة تلقائياً من YouTube/Dailymotion، أو استخدام صورة المقال"
                            : videoThumbnailUrl === imageUrl 
                              ? "سيتم استخدام صورة المقال الرئيسية كصورة مصغرة"
                              : "صورة مخصصة للفيديو"}
                        </p>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Article Media Attachments - Visible in Sidebar for editing articles */}
            {!isNewArticle && (
              <Card className="order-[71] border-border/80 shadow-sm lg:order-none">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <Paperclip className="h-4 w-4 text-primary" />
                      المرفقات
                    </span>
                    <Badge variant="outline" className="text-xs">
                      {editableAttachments.length}
                    </Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-xs text-muted-foreground">
                    {editorV2
                      ? "صور مرفقة من البريد أو واتساب — اسحبها لإعادة الترتيب"
                      : "صور مرفقة من البريد أو واتساب — بما فيها المراجع اليتيمة بلا معاينة"}
                  </p>
                  
                  {/* المحرر الجديد: القائمة كاملة مع الترتيب بالسحب هنا (حُذف القسم المكرر تحت الألبوم).
                      السابق: معاينة سريعة لأول 6 (يشمل اليتامى). */}
                  {editableAttachments.length > 0 && editorV2 ? (
                    <div className="max-h-[420px] overflow-y-auto rounded-lg border bg-muted/10 p-2" dir="rtl" data-testid="sidebar-attachments-sortable">
                      <DndContext
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragEnd={handleAttachmentDragEnd}
                      >
                        <SortableContext
                          items={editableAttachments.map((asset: any) => asset.id)}
                          strategy={rectSortingStrategy}
                        >
                          <div className="grid grid-cols-2 gap-2">
                            {editableAttachments.map((asset: any, index: number) => (
                              <SortableAttachmentItem
                                key={asset.id}
                                asset={asset}
                                index={index}
                                onDelete={(id) => deleteAttachmentMutation.mutate(id)}
                                isDeleting={deleteAttachmentMutation.isPending}
                              />
                            ))}
                          </div>
                        </SortableContext>
                      </DndContext>
                    </div>
                  ) : editableAttachments.length > 0 ? (
                    <div className="grid grid-cols-3 gap-2">
                      {editableAttachments.slice(0, 6).map((asset: any, index: number) => {
                          const previewUrl = mediaAssetUrl(asset);
                          return (
                            <div 
                              key={asset.id} 
                              className={`relative aspect-square rounded-md border bg-muted/30 ${
                                !previewUrl ? "border-dashed border-amber-400" : ""
                              }`}
                            >
                              {previewUrl ? (
                                <img
                                  src={previewUrl}
                                  alt={asset.altText || `مرفق ${index + 1}`}
                                  className="w-full h-full object-cover rounded-md"
                                  loading="lazy"
                                />
                              ) : (
                                <div className="flex h-full w-full flex-col items-center justify-center gap-0.5 px-1 text-center bg-amber-50 dark:bg-amber-950/30 rounded-md">
                                  <AlertCircle className="h-4 w-4 text-amber-600" />
                                  <span className="text-[9px] font-bold text-amber-800 dark:text-amber-200">بلا صورة</span>
                                </div>
                              )}
                              <Button
                                variant="destructive"
                                size="icon"
                                className="no-min-touch-size absolute top-1 left-1 h-6 w-6 shadow-lg border border-white/30"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  deleteAttachmentMutation.mutate(asset.id);
                                }}
                                disabled={deleteAttachmentMutation.isPending}
                                aria-label="حذف المرفق"
                                title="حذف المرفق"
                                data-testid={`button-delete-attachment-sidebar-${index}`}
                              >
                                {deleteAttachmentMutation.isPending ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <X className="h-3 w-3" />
                                )}
                              </Button>
                            </div>
                          );
                        })}
                    </div>
                  ) : (
                    <div className="text-center py-4 text-muted-foreground border-2 border-dashed rounded-lg bg-muted/20">
                      <Paperclip className="h-6 w-6 mx-auto mb-2 opacity-50" />
                      <p className="text-xs">لا توجد مرفقات</p>
                    </div>
                  )}
                  
                  {!editorV2 && editableAttachments.length > 6 && (
                    <p className="text-xs text-center text-muted-foreground">
                      +{editableAttachments.length - 6} مرفق آخر
                    </p>
                  )}
                  
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full gap-2"
                    onClick={() => setShowAttachmentUploadDialog(true)}
                    data-testid="button-add-attachment-sidebar"
                  >
                    <ImagePlus className="h-4 w-4" />
                    إضافة مرفق
                  </Button>
                </CardContent>
              </Card>
            )}

            {/* SEO Settings — حقول + معاينة + أدوات متقدمة (تحليل/سوشال). الألبوم نُقل لقسم الوسائط */}
            <Card
              id="editor-section-seo"
              className="order-[72] scroll-mt-20 border-border/80 shadow-sm lg:order-none"
            >
              <CardHeader className="space-y-2 pb-3">
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Hash className="h-4 w-4 text-primary" />
                    تحسين الظهور (SEO)
                  </CardTitle>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => generateSeoMutation.mutate()}
                    disabled={generateSeoMutation.isPending || !title || !content}
                    title={!title || !content ? "يجب إدخال العنوان والمحتوى أولاً" : "توليد SEO ذكي بالذكاء الاصطناعي"}
                    className="no-min-touch-size h-7 px-2.5 gap-1.5 shrink-0"
                    data-testid="button-generate-seo"
                  >
                    <Sparkles className={`h-3.5 w-3.5 ${generateSeoMutation.isPending ? 'text-muted-foreground animate-pulse' : 'text-primary'}`} />
                    <span className="text-xs">{generateSeoMutation.isPending ? 'جاري التوليد...' : 'توليد SEO'}</span>
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  عنوان ووصف الظهور في البحث، مع تحليل متقدم وبطاقات السوشال بعد الحفظ.
                </p>
              </CardHeader>
              <CardContent>
                {(() => {
                  const seoFields = (
                  <>
                    {/* SEO AI Analysis Button */}
                    {!isNewArticle && (
                      <div className="flex items-center justify-between gap-3 p-3 bg-muted/50 rounded-lg">
                        <div className="min-w-0">
                          <p className="text-sm font-medium">تحليل SEO بالذكاء الاصطناعي</p>
                          <p className="text-xs text-muted-foreground">
                            توصيات لتحسين ظهور المقال في محركات البحث
                          </p>
                        </div>
                        <Button
                          variant="default"
                          size="sm"
                          onClick={() => analyzeSEOMutation.mutate()}
                          disabled={isAnalyzingSEO || !id}
                          data-testid="button-analyze-seo"
                        >
                          {isAnalyzingSEO ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin ml-2" />
                              جاري التحليل...
                            </>
                          ) : (
                            <>
                              <Sparkles className="h-4 w-4 ml-2" />
                              تحليل SEO
                            </>
                          )}
                        </Button>
                      </div>
                    )}
                    
                    {/* Social Media Cards Generation Button */}
                    {!isNewArticle && (
                      <div className="space-y-4">
                        <div className="flex items-center justify-between p-3 bg-primary/5 border border-primary/20 rounded-lg">
                          <div>
                            <p className="text-sm font-medium">توليد بطاقات السوشال ميديا</p>
                            <p className="text-xs text-muted-foreground">
                              إنشاء بطاقات مُحسّنة لـ Twitter, Instagram, Facebook و WhatsApp
                            </p>
                          </div>
                          <Button
                            variant="default"
                            size="sm"
                            onClick={() => generateSocialCardsMutation.mutate()}
                            disabled={isGeneratingSocialCards || !id}
                            data-testid="button-generate-social-cards"
                          >
                            {isGeneratingSocialCards ? (
                              <>
                                <Loader2 className="h-4 w-4 animate-spin ml-2" />
                                جاري التوليد...
                              </>
                            ) : (
                              <>
                                <Share2 className="h-4 w-4 ml-2" />
                                توليد البطاقات
                              </>
                            )}
                          </Button>
                        </div>

                        {/* Generated Social Cards Display */}
                        {generatedSocialCards && Object.keys(generatedSocialCards).length > 0 && (
                          <div className="p-4 bg-muted/50 border rounded-lg space-y-4">
                            <div className="flex items-center justify-between">
                              <p className="text-sm font-medium">البطاقات المولدة</p>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setGeneratedSocialCards(null)}
                                className="h-auto py-1 px-2 text-xs"
                              >
                                إخفاء
                              </Button>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                              {Object.entries(generatedSocialCards).map(([platform, url]) => url && (
                                <div key={platform} className="space-y-2">
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs font-medium capitalize">{platform}</span>
                                    <Badge variant="secondary" className="text-xs">
                                      {platform === 'instagram' ? '1:1' : '16:9'}
                                    </Badge>
                                  </div>
                                  <div className="relative group">
                                    <img 
                                      src={url} 
                                      alt={`${platform} card`}
                                      className="w-full rounded-md border"
                                      data-testid={`img-social-card-${platform}`}
                                    />
                                    <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2 rounded-md">
                                      <Button
                                        size="sm"
                                        variant="secondary"
                                        onClick={() => window.open(url, '_blank')}
                                        data-testid={`button-view-${platform}`}
                                      >
                                        <ExternalLink className="h-3 w-3 ml-1" />
                                        عرض
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="secondary"
                                        onClick={() => {
                                          const link = document.createElement('a');
                                          link.href = url;
                                          link.download = `${platform}-card.png`;
                                          link.click();
                                        }}
                                        data-testid={`button-download-${platform}`}
                                      >
                                        <Download className="h-3 w-3 ml-1" />
                                        تحميل
                                      </Button>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs font-semibold">عنوان SEO</Label>
                        <span className="text-[11px] tabular-nums text-muted-foreground">
                          {(metaTitle || "").length}/70 حرف
                        </span>
                      </div>
                      <Input
                        value={metaTitle}
                        onChange={(e) => setMetaTitle(e.target.value)}
                        placeholder={title || "عنوان للصفحة..."}
                        maxLength={70}
                        data-testid="input-meta-title"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs font-semibold">وصف SEO</Label>
                        <span className="text-[11px] tabular-nums text-muted-foreground">
                          {(metaDescription || "").length}/160 حرف
                        </span>
                      </div>
                      <Textarea
                        value={metaDescription}
                        onChange={(e) => setMetaDescription(e.target.value)}
                        placeholder={excerpt || "وصف قصير..."}
                        rows={editorV2 ? 5 : 3}
                        maxLength={160}
                        data-testid="textarea-meta-description"
                      />
                    </div>

                    <TagInput
                      label="الكلمات المفتاحية"
                      tags={keywords}
                      onTagsChange={setKeywords}
                      placeholder="اكتب كلمة واضغط Enter..."
                      testId="input-keywords"
                    />
                    {/* مساحة سفلية حتى لا يُقطع آخر صف من الكلمات عند نهاية الصفحة */}
                    <div className="h-6 lg:h-10" aria-hidden />
                  </>
                  );
                  const seoPreview = (
                  <>
                    <SeoPreview
                      title={metaTitle || title}
                      description={metaDescription || excerpt}
                      slug={slug}
                    />
                  </>
                  );
                  // المحرر الجديد: الحقول بعرض كامل ثم المعاينة تحتها مباشرة (بلا تبويبات).
                  return editorV2 ? (
                    <div className="space-y-4" data-testid="seo-v2">
                      {seoFields}
                      <div className="space-y-2 rounded-xl border border-border/70 bg-muted/20 p-3">
                        <p className="text-xs font-semibold text-muted-foreground">المعاينة</p>
                        {seoPreview}
                      </div>
                    </div>
                  ) : (
                <Tabs defaultValue="seo" className="w-full">
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="seo">الحقول</TabsTrigger>
                    <TabsTrigger value="preview">المعاينة</TabsTrigger>
                  </TabsList>
                  
                  <TabsContent value="seo" className="space-y-4">
                    {seoFields}
                  </TabsContent>

                  <TabsContent value="preview">
                    {seoPreview}
                  </TabsContent>
                </Tabs>
                  );
                })()}
              </CardContent>
            </Card>
          </div>}
        </div>
       </div>
      </div>

      {isOpinionAuthor && (
        <WriterMobileReadinessBar
          items={writerReadinessItems}
          onPickDay={() => setShowDayGate(true)}
          onSaveDraft={() => void handleWriterSaveDraft()}
          onSubmit={handleSubmitForReviewGated}
          isSaving={isSaving || submitReviewMutation.isPending}
          submitDisabled={isSaving || submitReviewMutation.isPending || isLockedByOther || hasBlockingActiveOpinionArticle}
          isResubmit={reviewStatus === "needs_changes"}
        />
      )}
      {isOpinionAuthor && (
        <WriterUnsentDraftDialog
          state={unsentDraftState}
          onSubmitNow={() => {
            setUnsentDraftState(null);
            // الحفظ اليدوي الناجح يوقف الحفظ التلقائي؛ نعيده هنا بعد أن ثبت رقم المقال في الرابط.
            serverAutosave.resumeAfterManualSave();
            handleSubmitForReviewGated();
          }}
          onLater={() => {
            setUnsentDraftState(null);
            navigate("/dashboard/opinion-author");
          }}
        />
      )}

      {/* Mobile sticky actions */}
      {!isOpinionAuthor && (
        <div
          className="lg:hidden fixed inset-x-0 bottom-0 z-40 border-t border-border/70 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(0,0,0,0.06)]"
          data-testid="editor-mobile-action-bar"
        >
          <div className="mx-auto flex max-w-lg items-center gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground truncate">
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-bold tabular-nums",
                    readinessReady === readinessTotal
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      : "bg-primary/10 text-primary"
                  )}
                >
                  جاهز {readinessReady}/{readinessTotal}
                </span>
                <span className="tabular-nums">{plainContentWords} كلمة</span>
                <EditorSavePill
                  view={saveView}
                  lastSavedAt={lastServerSavedAt}
                  onRetry={serverAutosave.saveNow}
                  className="px-2 py-0.5 text-[11px]"
                  testId="editor-save-state-bar"
                />
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleSave(false)}
              disabled={isSaving || isLockedByOther}
              className="no-min-touch-size h-9 gap-1.5"
              data-testid="button-save-draft-mobile-bar"
            >
              {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {status === "scheduled" || status === "published" || status === BOT_DRAFT_READY_STATUS ? "حفظ" : "مسودة"}
            </Button>
            {canReferToChief && (
              <ChiefReferralButton
                compact
                onClick={() => setReferDialogOpen(true)}
                disabled={isSaving || isLockedByOther || referSubmitting}
                testId="button-refer-chief-mobile-bar"
              />
            )}
            <Button
              size="sm"
              onClick={() => {
                if (referralLocked) {
                  void handleSave(false);
                  return;
                }
                if (!canPublish) {
                  void handleSaveAndSubmitForReview();
                  return;
                }
                void handleSave(true);
              }}
              disabled={isSaving || submitReviewMutation.isPending || isLockedByOther || (!canPublish && hasBlockingActiveOpinionArticle)}
              className="no-min-touch-size h-9 gap-1.5 min-w-[5.5rem]"
              data-testid="button-publish-mobile-bar"
            >
              {isSaving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              {referralLocked
                ? "حفظ التعديلات"
                : canPublish
                ? (!isNewArticle && status === "published" ? "تحديث" : publishType === "scheduled" ? "جدولة" : "نشر")
                : isOpinionAuthor ? "إرسال للتحرير" : "إرسال للمراجعة"}
            </Button>
          </div>
        </div>
      )}

      {/* Media Library Picker - Hidden for opinion authors */}
      {!isOpinionAuthor && (
        <MediaLibraryPicker
          isOpen={showMediaPicker}
          onClose={() => setShowMediaPicker(false)}
          onSelect={(media: MediaFile) => {
            applyLibraryImage(media);
            setShowMediaPicker(false);
          }}
          articleTitle={title}
          articleContent={content?.substring(0, 500)}
          articleBody={content}
          currentImageUrl={imageUrl}
          uploadPurpose="article-library"
        />
      )}

      {/* حاجز الحقوق: توثيق سريع لحقوق الصورة البارزة قبل النشر */}
      <HeroRightsDialog
        open={HERO_RIGHTS_GATE_ENABLED && !!rightsGateMediaId}
        mediaId={rightsGateMediaId}
        onContinue={() => {
          setRightsGateMediaId(null);
          rightsGateBypassRef.current = true;
          void handleSave(true);
        }}
        onCancel={() => setRightsGateMediaId(null)}
      />

      {/* اقتطاع صورة الواجهة (16:9) من الإنفوجرافيك الكامل */}
      {isInfographicMode && (
        <InfographicBannerCropDialog
          open={showInfographicCropDialog}
          onOpenChange={setShowInfographicCropDialog}
          sourceUrl={imageUrl}
          localFile={heroLocalFile && heroLocalFile.url === imageUrl ? heroLocalFile.file : null}
          onCropped={uploadInfographicBannerFile}
        />
      )}

      {/* Logo Composer Dialog - fit/merge logos on white 16:9 canvas */}
      <LogoComposerDialog
        open={showLogoComposer}
        onOpenChange={setShowLogoComposer}
        onImageReady={uploadFeaturedImageFile}
      />

      {/* AI Image Generator Dialog for Featured Image */}
      <AIImageGeneratorDialog
        open={showAIImageDialog}
        onClose={() => setShowAIImageDialog(false)}
        onImageGenerated={(generatedUrl, alt) => {
          // Set the generated image as the featured image
          setImageUrl(generatedUrl);
          setIsAiGeneratedImage(true);
          setShowAIImageDialog(false);
          toast({
            title: "تم توليد الصورة البارزة",
            description: "تم إضافة الصورة المولدة بالذكاء الاصطناعي كصورة بارزة للمقال",
          });
        }}
        articleContext={{
          title,
          excerpt,
          category:
            allCategories.find((cat) => cat.id === categoryId)?.slug ||
            allCategories.find((cat) => cat.id === categoryId)?.nameAr,
        }}
      />

      <OpenAIImageGeneratorDialog
        userId={user?.id || ""}
        open={showOpenAIImageDialog}
        onClose={() => setShowOpenAIImageDialog(false)}
        articleTitle={title}
        articleExcerpt={excerpt}
        onImageGenerated={(generatedUrl) => {
          setImageUrl(generatedUrl);
          setIsAiGeneratedImage(true);
          toast({ title: "تم استخدام صورة GPT", description: "أُضيفت الصورة المولّدة كصورة بارزة. احفظ الخبر لتثبيت التغيير." });
        }}
      />

      {/* Infographic Generator Dialog */}
      <InfographicGeneratorDialog
        open={showInfographicDialog}
        onClose={() => setShowInfographicDialog(false)}
        onImageGenerated={(generatedUrl, altText) => {
          // Set the generated infographic as the featured image
          setImageUrl(generatedUrl);
          setIsAiGeneratedImage(true);
          setShowInfographicDialog(false);
          toast({
            title: "تم توليد الإنفوجرافيك!",
            description: "تم إضافة الإنفوجرافيك كصورة بارزة للمقال",
          });
        }}
        initialContent={content ? 
          // Extract key points from article content for infographic
          content
            .replace(/<[^>]*>/g, '') // Remove HTML tags
            .substring(0, 500) // Take first 500 chars
          : title || ""
        }
        language="ar"
      />

      {/* Story Cards Generator Dialog */}
      {showStoryCardsDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-background rounded-lg shadow-lg w-full max-w-4xl max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-2xl font-bold">إنشاء القصص المصورة</h2>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setShowStoryCardsDialog(false)}
                aria-label="إغلاق"
                title="إغلاق"
                data-testid="button-close-story-cards"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <StoryCardsGenerator
              articleId={article?.id || "new"}
              articleTitle={title}
              articleContent={content}
              articleCategory={
                categories.find(c => c.id === categoryId)?.nameAr || "أخبار"
              }
              articleImage={imageUrl}
              articleAuthor={
                reporterId || 
                opinionAuthorId || 
                "سبق"
              }
              onComplete={() => {
                setShowStoryCardsDialog(false);
                toast({
                  title: "تم إنشاء القصص المصورة",
                  description: "تمت إضافة القصص المصورة للمقال بنجاح",
                });
              }}
            />
          </div>
        </div>
      )}

      {/* Album Image Upload Dialog */}
      <ImageUploadDialog
        open={showAlbumUploadDialog}
        onOpenChange={setShowAlbumUploadDialog}
        onImageUploaded={(url) => {
          console.log('[AlbumUpload] Single image uploaded:', url);
          setAlbumImages(prev => {
            const newImages = [...prev, url];
            console.log('[AlbumUpload] New album images state:', newImages);
            return newImages;
          });
          toast({
            title: "تمت إضافة الصورة",
            description: "تمت إضافة الصورة إلى الألبوم بنجاح",
          });
        }}
        onAllImagesUploaded={(urls) => {
          console.log('[AlbumUpload] All images uploaded:', urls);
          const validUrls = urls.filter(url => typeof url === 'string' && url.trim().length > 0);
          if (validUrls.length !== urls.length) {
            console.warn('[AlbumUpload] Filtered out invalid URLs:', urls.length - validUrls.length);
          }
          setAlbumImages(prev => {
            const newImages = [...prev, ...validUrls];
            console.log('[AlbumUpload] New album images state (all):', newImages);
            return newImages;
          });
          toast({
            title: "تم رفع الصور بنجاح",
            description: `تمت إضافة ${validUrls.length} صورة إلى الألبوم`,
          });
        }}
        multiple={true}
        maxFiles={10}
        uploadPurpose="article-album"
      />

      {/* Attachment Upload Dialog - uses MediaLibraryPicker for better integration */}
      <MediaLibraryPicker
        isOpen={showAttachmentUploadDialog}
        onClose={() => setShowAttachmentUploadDialog(false)}
        onSelect={(media: MediaFile) => {
          addAttachmentMutation.mutate({ 
            mediaFileId: media.id, 
            altText: media.altText || media.title || "مرفق جديد" 
          });
        }}
        articleTitle={title}
        articleContent={content?.substring(0, 500)}
        uploadPurpose="article-attachment"
      />
    </DashboardLayout>
  );
}

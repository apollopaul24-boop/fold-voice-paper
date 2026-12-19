import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AudioLines,
  Check,
  Eye,
  EyeOff,
  Feather,
  Lock,
  Mic,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Stamp,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { drawMicSkin, MIC_SKINS } from '../engine/micSkins';
import { drawWriteSkin, WRITE_SKINS } from '../engine/writeSkins';
import { getIdeaEmblemMeta, getTodoEmblemMeta, IDEA_EMBLEMS, TODO_EMBLEMS } from '../engine/emblemArt';
import { fetchVoiceHealth, resolveApiBaseUrl, type CloudVoiceHealth } from '../engine/cloudTranscribe';
import { EmblemIcon } from './EmblemIcon';
import { playSkinTick } from '../engine/soundFoley';
import type {
  CatchInputMode,
  FoldSettings,
  IdeaEmblemId,
  MicSkinId,
  MicSkinMeta,
  TodoEmblemId,
  VoiceEngineChoice,
  WriteSkinId,
  WriteSkinMeta,
} from '../types/fold';

export type StudioTab = 'voice' | 'write' | 'emblems' | 'audio';

const MicSkinThumb: React.FC<{ skin: MicSkinMeta }> = ({ skin }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    drawMicSkin(ctx, c.width, c.height, {
      skinId: skin.id,
      time: 0.4,
      recording: false,
      level: 0.25,
      pressAmount: 0,
      rebound: 0,
      ripples: [],
      writingProgress: 0.65,
    });
  }, [skin.id]);

  return (
    <div
      className="w-14 h-14 rounded-2xl flex items-center justify-center overflow-hidden shrink-0 border"
      style={{ backgroundColor: skin.bg, borderColor: skin.surfaceBorder }}
    >
      <canvas ref={ref} width={140} height={140} className="w-12 h-12 block" />
    </div>
  );
};

const WriteSkinThumb: React.FC<{ skin: WriteSkinMeta }> = ({ skin }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    drawWriteSkin(ctx, c.width, c.height, {
      skinId: skin.id,
      time: 0.4,
      energy: 0.2,
      charProgress: 0.5,
      keyPulse: 0,
    });
  }, [skin.id]);

  return (
    <div
      className="w-14 h-14 rounded-2xl flex items-center justify-center overflow-hidden shrink-0 border"
      style={{ backgroundColor: skin.bg, borderColor: skin.surfaceBorder }}
    >
      <canvas ref={ref} width={140} height={140} className="w-12 h-12 block" />
    </div>
  );
};

interface SkinStudioSheetProps {
  open: boolean;
  onClose: () => void;
  activeMode: CatchInputMode;
  initialTab?: StudioTab | null;
  settings: FoldSettings;
  onUpdateSettings: (patch: Partial<FoldSettings>) => void;
  onSelectMicSkin: (id: MicSkinId) => void;
  onSelectWriteSkin: (id: WriteSkinId) => void;
  onSelectTodoEmblem: (id: TodoEmblemId) => void;
  onSelectIdeaEmblem: (id: IdeaEmblemId) => void;
  onPasscodeVerified?: () => void;
}

export const SkinStudioSheet: React.FC<SkinStudioSheetProps> = ({
  open,
  onClose,
  activeMode,
  initialTab,
  settings,
  onUpdateSettings,
  onSelectMicSkin,
  onSelectWriteSkin,
  onSelectTodoEmblem,
  onSelectIdeaEmblem,
  onPasscodeVerified,
}) => {
  const [galleryTab, setGalleryTab] = useState<StudioTab>(activeMode);
  const [health, setHealth] = useState<CloudVoiceHealth | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [passcodeDraft, setPasscodeDraft] = useState(settings.accessPasscode);
  const [apiBaseDraft, setApiBaseDraft] = useState(settings.cloudApiBaseUrl);
  const [showPasscode, setShowPasscode] = useState(false);
  const [verifyFeedback, setVerifyFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const probeHealth = useCallback(async (codeToTest: string, baseToTest: string) => {
    setCheckingHealth(true);
    const res = await fetchVoiceHealth(codeToTest, baseToTest);
    setHealth(res);
    setCheckingHealth(false);
    return res;
  }, []);

  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setGalleryTab(initialTab || activeMode);
      setPasscodeDraft(settings.accessPasscode);
      setApiBaseDraft(settings.cloudApiBaseUrl);
      setVerifyFeedback(null);
      void probeHealth(settings.accessPasscode, settings.cloudApiBaseUrl);
    }
    wasOpenRef.current = open;
  }, [open, initialTab, activeMode, settings.accessPasscode, settings.cloudApiBaseUrl, probeHealth]);

  const handleSaveAndVerifyPasscode = async () => {
    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
    const clean = passcodeDraft.trim();
    const cleanBase = apiBaseDraft.trim().replace(/\/+$/, '');
    onUpdateSettings({ accessPasscode: clean, cloudApiBaseUrl: cleanBase });
    const res = await probeHealth(clean, cleanBase);

    if (!res.reachable) {
      setVerifyFeedback({ ok: false, text: '已保存暗号，当前未检测到云端语音服务' });
      return;
    }
    if (res.requiresPasscode && !res.passcodeValid) {
      setVerifyFeedback({ ok: false, text: '暗号与服务端不匹配，请重新确认' });
      return;
    }
    setVerifyFeedback({
      ok: true,
      text:
        res.defaultProvider === 'none'
          ? '暗号已通过 · 等待服务端配置 Gemini / SenseVoice Key'
          : `连接成功 · 已解锁 ${res.providers.gemini ? 'Gemini Flash' : 'SenseVoice'}`,
    });
    onPasscodeVerified?.();
  };

  const activeTodoMeta = getTodoEmblemMeta(settings.todoEmblemId);
  const activeIdeaMeta = getIdeaEmblemMeta(settings.ideaEmblemId);

  const engineOptions: Array<{
    id: VoiceEngineChoice;
    title: string;
    desc: string;
    badge?: string;
    ready: boolean;
  }> = [
    {
      id: 'auto',
      title: '自动优选（推荐）',
      desc: '优先使用云端 Gemini Flash，未配置时平滑回退 SenseVoice 或本地模式',
      badge: '默认',
      ready: true,
    },
    {
      id: 'gemini',
      title: 'Google Gemini Flash',
      desc: '一步听原声完成中文/中英混说高精转写 + 克制拆待办与灵感',
      badge: health?.providers.gemini ? '已就绪' : '待填 Key',
      ready: Boolean(health?.providers.gemini),
    },
    {
      id: 'sensevoice',
      title: '阿里 SenseVoiceSmall（硅基流动）',
      desc: '预留第二插座 · 纯中文口音极速转写 + 免费 Qwen 结构整理',
      badge: health?.providers.sensevoice ? '已就绪' : '待填 Key',
      ready: Boolean(health?.providers.sensevoice),
    },
    {
      id: 'local',
      title: '仅本机浏览器',
      desc: '不上传云端音频，仅用系统内置语音识别与本地规则整理',
      badge: '离线',
      ready: true,
    },
  ];

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="画室与语音设置"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-[#141413]/45 backdrop-blur-[2px]"
          />

          <motion.div
            initial={{ y: '100%', opacity: 0.85 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0.85 }}
            transition={{ type: 'spring', damping: 30, stiffness: 320 }}
            className="relative z-10 w-full max-w-[460px] max-h-[86vh] bg-[#FAF9F5] text-[#1F1E1D] rounded-t-[28px] sm:rounded-[28px] border border-[#E4DDD0] flex flex-col overflow-hidden"
          >
            {/* Header + 4-Tab Studio Switcher (话筒 / 落纸 / 印记 / 语音) */}
            <div className="px-6 pt-5 pb-4 border-b border-[#EAE4D7] space-y-3.5">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[11px] tracking-[0.14em] uppercase text-[#8C867C]">
                    SKIN &amp; VOICE STUDIO · 画室与语音
                  </div>
                  <h2 className="font-editorial text-[21px] font-medium text-[#141413] mt-0.5">
                    {galleryTab === 'voice'
                      ? '话筒皮肤（M11–M20）'
                      : galleryTab === 'write'
                        ? '落纸皮肤（W11–W20）'
                        : galleryTab === 'emblems'
                          ? '手绘印记（待办 / 灵感）'
                          : '折声云端耳朵 · 语音识别'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="关闭画室"
                  className="w-9 h-9 rounded-full flex items-center justify-center bg-[#F1EDE4] text-[#5C5852] hover:text-[#141413] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-4 p-1 rounded-full bg-[#EFE9DC] border border-[#E2DAC9]">
                {(
                  [
                    { id: 'voice', label: '话筒', icon: Mic },
                    { id: 'write', label: '落纸', icon: Feather },
                    { id: 'emblems', label: '印记', icon: Stamp },
                    { id: 'audio', label: '语音', icon: AudioLines },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = galleryTab === item.id;
                  const needsLockDot =
                    item.id === 'audio' &&
                    health?.reachable &&
                    health.requiresPasscode &&
                    !health.passcodeValid;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
                        setGalleryTab(item.id);
                      }}
                      className={`relative inline-flex items-center justify-center gap-1 py-1.5 rounded-full text-[11.5px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#FAF9F5] text-[#141413] shadow-[0_1px_3px_rgba(20,20,19,0.08)]'
                          : 'text-[#736C61]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{item.label}</span>
                      {needsLockDot && (
                        <span className="w-1.5 h-1.5 rounded-full bg-[#D97757]" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Body */}
            <div className="overflow-y-auto px-5 py-4 space-y-5">
              {galleryTab === 'audio' ? (
                <div className="space-y-4">
                  {/* Live Cloud Backend Health Status Card */}
                  <div className="bg-[#FFFFFF] border border-[#E6E1D6] rounded-[20px] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                            !health?.reachable
                              ? 'bg-[#B7AFA2]'
                              : health.requiresPasscode && !health.passcodeValid
                                ? 'bg-[#D97757]'
                                : health.defaultProvider !== 'none'
                                  ? 'bg-[#5E7C63]'
                                  : 'bg-[#D8A355]'
                          }`}
                        />
                        <span className="text-[13.5px] font-medium text-[#141413]">
                          {checkingHealth
                            ? '正在检测云端语音通道…'
                            : !health?.reachable
                              ? '云端通道离线（当前使用本地兜底）'
                              : health.requiresPasscode && !health.passcodeValid
                                ? '云端通道已在线 · 待输入专属暗号'
                                : health.defaultProvider !== 'none'
                                  ? `云端转写已就绪 · ${health.providers.gemini ? `Gemini (${health.geminiModel})` : 'SenseVoice'}`
                                  : '云端通道已在线 · 待配置免费 API Key'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void probeHealth(passcodeDraft, apiBaseDraft)}
                        aria-label="刷新状态"
                        className="p-1.5 rounded-full text-[#7C756A] hover:text-[#141413] hover:bg-[#F1EDE4] cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${checkingHealth ? 'animate-spin' : ''}`} />
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-2 text-[11px]">
                      <span
                        className={`px-2.5 py-0.5 rounded-full ${
                          health?.providers.gemini
                            ? 'bg-[#E9F0E7] text-[#3B5B40]'
                            : 'bg-[#F3EFE6] text-[#8C8477]'
                        }`}
                      >
                        Gemini Flash · {health?.providers.gemini ? '已激活' : '未配置 Key'}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full ${
                          health?.providers.sensevoice
                            ? 'bg-[#E9F0E7] text-[#3B5B40]'
                            : 'bg-[#F3EFE6] text-[#8C8477]'
                        }`}
                      >
                        SenseVoice · {health?.providers.sensevoice ? '已激活' : '预留插座'}
                      </span>
                    </div>
                  </div>

                  {/* Personal Passcode Lock */}
                  <div className="bg-[#FFFFFF] border border-[#E6E1D6] rounded-[20px] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#141413]">
                        <Lock className="w-3.5 h-3.5 text-[#D97757]" />
                        <span>个人专属暗号锁</span>
                      </div>
                      <span className="text-[10.5px] text-[#8C8477]">填一次即永久记住</span>
                    </div>
                    <p className="text-[11.5px] text-[#7A7368] leading-relaxed">
                      防止陌生人白蹭你的免费语音额度；只需在手机填一次与服务端一致的暗号，无需注册登录。
                    </p>
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <input
                          type={showPasscode ? 'text' : 'password'}
                          value={passcodeDraft}
                          onChange={(e) => setPasscodeDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleSaveAndVerifyPasscode();
                          }}
                          placeholder="输入你的专属暗号…"
                          className="w-full pl-3 pr-9 py-2 text-[13px] rounded-xl bg-[#FAF8F2] border border-[#E2DCCE] focus:outline-none focus:border-[#D97757]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPasscode((v) => !v)}
                          aria-label={showPasscode ? '隐藏暗号' : '显示暗号'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8C8477] hover:text-[#141413] cursor-pointer"
                        >
                          {showPasscode ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleSaveAndVerifyPasscode()}
                        className="px-3.5 py-2 rounded-xl text-[12px] font-medium bg-[#181715] text-[#FAF9F5] hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        保存并测试
                      </button>
                    </div>
                    {verifyFeedback && (
                      <p
                        className="text-[11.5px] leading-snug"
                        style={{ color: verifyFeedback.ok ? '#3E5E43' : '#B84D2E' }}
                      >
                        {verifyFeedback.ok ? '✓ ' : '• '}
                        {verifyFeedback.text}
                      </p>
                    )}

                    <div className="pt-2 border-t border-[#F1EDE4] space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-[#8C8477]">
                        <span>云端中转地址（Cloudflare Worker）</span>
                        <span>{resolveApiBaseUrl(apiBaseDraft) ? '独立云端' : '同域 / 本地'}</span>
                      </div>
                      <input
                        type="url"
                        value={apiBaseDraft}
                        onChange={(e) => setApiBaseDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleSaveAndVerifyPasscode();
                        }}
                        placeholder={resolveApiBaseUrl() || '留空自动使用默认云端地址'}
                        className="w-full px-3 py-1.5 text-[12px] rounded-xl bg-[#FAF8F2] border border-[#E2DCCE] focus:outline-none focus:border-[#D97757]"
                      />
                    </div>
                  </div>

                  {/* Engine Selector */}
                  <div className="space-y-2">
                    <div className="px-0.5 text-[11.5px] font-medium text-[#5C564C]">首选语音引擎</div>
                    <div className="space-y-2">
                      {engineOptions.map((opt) => {
                        const selected = settings.voiceEngine === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
                              onUpdateSettings({ voiceEngine: opt.id });
                            }}
                            className={`w-full text-left p-3 rounded-[16px] border transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                              selected
                                ? 'bg-[#FAF0EB] border-[#D97757]'
                                : 'bg-[#FFFFFF] border-[#E6E1D6] hover:border-[#CFC7B8]'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-[13px] font-medium text-[#141413]">{opt.title}</span>
                                {opt.badge && (
                                  <span
                                    className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                                      opt.ready
                                        ? 'bg-[#E9F0E7] text-[#3B5B40]'
                                        : 'bg-[#EFE9DC] text-[#7A7368]'
                                    }`}
                                  >
                                    {opt.badge}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-[#746D62] mt-1 leading-relaxed">{opt.desc}</p>
                            </div>
                            {selected && (
                              <span className="w-5 h-5 rounded-full bg-[#D97757] text-[#FAF9F5] flex items-center justify-center shrink-0 mt-0.5">
                                <Check className="w-3 h-3" />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Privacy Promise */}
                  <div className="flex items-start gap-2.5 px-3.5 py-3 rounded-2xl bg-[#F3EFE6] text-[11.5px] text-[#6B6357] leading-relaxed">
                    <ShieldCheck className="w-4 h-4 text-[#5E7C63] shrink-0 mt-0.5" />
                    <span>
                      你的纸盒笔记与原声录音始终仅存在本机 IndexedDB；云端无服务器通道只做无状态转写，不落库、不留存你的私密念头。
                    </span>
                  </div>
                </div>
              ) : galleryTab === 'emblems' ? (
                <div className="space-y-5">
                  {/* Live Pairing Preview Banner */}
                  <div className="bg-[#FFFFFF] border border-[#E6E1D6] rounded-[20px] p-3.5 grid grid-cols-2 gap-3">
                    <div className="flex items-center gap-2.5 bg-[#FAF8F2] rounded-2xl px-3 py-2.5">
                      <EmblemIcon id={settings.todoEmblemId} size={26} />
                      <div className="min-w-0">
                        <div className="text-[10px] text-[#A64628] font-medium">当前待办 · {activeTodoMeta.id}</div>
                        <div className="text-[12.5px] font-medium text-[#161513] truncate">{activeTodoMeta.name}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 bg-[#EDF2EA] rounded-2xl px-3 py-2.5">
                      <EmblemIcon id={settings.ideaEmblemId} size={26} />
                      <div className="min-w-0">
                        <div className="text-[10px] text-[#3E5E43] font-medium">当前灵感 · {activeIdeaMeta.id}</div>
                        <div className="text-[12.5px] font-medium text-[#161513] truncate">{activeIdeaMeta.name}</div>
                      </div>
                    </div>
                  </div>

                  {/* Todo Emblems 5x2 Grid (T01–T10) */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between px-0.5">
                      <span className="text-[12px] font-medium text-[#1A1917]">待办手绘印记（T01–T10）</span>
                      <span className="text-[10.5px] text-[#A64628]">{activeTodoMeta.desc}</span>
                    </div>
                    <div className="grid grid-cols-5 gap-2">
                      {TODO_EMBLEMS.map((em) => {
                        const selected = settings.todoEmblemId === em.id;
                        return (
                          <button
                            key={em.id}
                            type="button"
                            title={`${em.id} ${em.name}`}
                            onClick={() => onSelectTodoEmblem(em.id)}
                            className={`flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-[16px] border transition-all cursor-pointer ${
                              selected
                                ? 'bg-[#FAF0EB] border-[#D97757] shadow-[0_2px_8px_rgba(217,119,87,0.14)]'
                                : 'bg-[#FFFFFF] border-[#E6E1D6] hover:border-[#CFC7B8]'
                            }`}
                          >
                            <EmblemIcon id={em.id} size={28} />
                            <span className="text-[9.5px] font-medium text-[#5C564C] tabular-nums">{em.id}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Idea Emblems 5x2 Grid (I01–I10) */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between px-0.5">
                      <span className="text-[12px] font-medium text-[#1A1917]">灵感手绘印记（I01–I10）</span>
                      <span className="text-[10.5px] text-[#3E5E43]">{activeIdeaMeta.desc}</span>
                    </div>
                    <div className="grid grid-cols-5 gap-2">
                      {IDEA_EMBLEMS.map((em) => {
                        const selected = settings.ideaEmblemId === em.id;
                        return (
                          <button
                            key={em.id}
                            type="button"
                            title={`${em.id} ${em.name}`}
                            onClick={() => onSelectIdeaEmblem(em.id)}
                            className={`flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-[16px] border transition-all cursor-pointer ${
                              selected
                                ? 'bg-[#E9F0E7] border-[#5E8264] shadow-[0_2px_8px_rgba(94,130,100,0.14)]'
                                : 'bg-[#FFFFFF] border-[#E6E1D6] hover:border-[#CFC7B8]'
                            }`}
                          >
                            <EmblemIcon id={em.id} size={28} />
                            <span className="text-[9.5px] font-medium text-[#5C564C] tabular-nums">{em.id}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                /* 10 Skins Grid (Mic M11–M20 or Write W11–W20) */
                <div className="grid grid-cols-1 gap-2.5">
                  {galleryTab === 'voice'
                    ? MIC_SKINS.map((skin) => {
                        const selected = settings.skinId === skin.id;
                        return (
                          <button
                            key={skin.id}
                            type="button"
                            onClick={() => onSelectMicSkin(skin.id)}
                            className={`w-full text-left flex items-center gap-3.5 p-2.5 rounded-[18px] border transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#FAF0EB] border-[#D97757]'
                                : 'bg-[#FFFFFF] border-[#E6E1D6] hover:border-[#CFC7B8]'
                            }`}
                          >
                            <MicSkinThumb skin={skin} />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-[10.5px] font-semibold px-1.5 py-0.5 rounded bg-[#1F1E1D] text-[#FAF9F5]">
                                  {skin.id}
                                </span>
                                <span className="text-[14px] font-medium text-[#141413] truncate">
                                  {skin.name}
                                </span>
                              </div>
                              <p className="text-[11.5px] text-[#6E685F] mt-0.5 truncate">{skin.subtitle}</p>
                              <p className="text-[11px] text-[#A25335] mt-0.5 truncate">✦ {skin.motionNote}</p>
                            </div>
                            {selected && (
                              <span className="w-6 h-6 rounded-full bg-[#D97757] text-[#FAF9F5] flex items-center justify-center shrink-0">
                                <Check className="w-3.5 h-3.5" />
                              </span>
                            )}
                          </button>
                        );
                      })
                    : WRITE_SKINS.map((skin) => {
                        const selected = settings.writeSkinId === skin.id;
                        return (
                          <button
                            key={skin.id}
                            type="button"
                            onClick={() => onSelectWriteSkin(skin.id)}
                            className={`w-full text-left flex items-center gap-3.5 p-2.5 rounded-[18px] border transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#FAF0EB] border-[#D97757]'
                                : 'bg-[#FFFFFF] border-[#E6E1D6] hover:border-[#CFC7B8]'
                            }`}
                          >
                            <WriteSkinThumb skin={skin} />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-[10.5px] font-semibold px-1.5 py-0.5 rounded bg-[#1F1E1D] text-[#FAF9F5]">
                                  {skin.id}
                                </span>
                                <span className="text-[14px] font-medium text-[#141413] truncate">
                                  {skin.name}
                                </span>
                              </div>
                              <p className="text-[11.5px] text-[#6E685F] mt-0.5 truncate">{skin.subtitle}</p>
                              <p className="text-[11px] text-[#A25335] mt-0.5 truncate">✦ {skin.motionNote}</p>
                            </div>
                            {selected && (
                              <span className="w-6 h-6 rounded-full bg-[#D97757] text-[#FAF9F5] flex items-center justify-center shrink-0">
                                <Check className="w-3.5 h-3.5" />
                              </span>
                            )}
                          </button>
                        );
                      })}
                </div>
              )}

              {/* Tactile & Sound Toggles (always accessible below gallery tabs) */}
              {galleryTab !== 'audio' && (
                <div className="bg-[#FFFFFF] border border-[#E6E1D6] rounded-[18px] p-4 space-y-3.5">
                  <div className="text-[11px] tracking-[0.12em] uppercase text-[#8C867C]">
                    手感与微拟音
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      {settings.soundEnabled ? (
                        <Volume2 className="w-4 h-4 text-[#C15F3C]" />
                      ) : (
                        <VolumeX className="w-4 h-4 text-[#8C867C]" />
                      )}
                      <div>
                        <div className="text-[13.5px] font-medium text-[#141413]">纸张与干笔微拟音</div>
                        <div className="text-[11px] text-[#8C867C]">洗牌抽纸、敲字纸笔声、松手折纸、干笔划待办</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ soundEnabled: !settings.soundEnabled })}
                      className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer ${
                        settings.soundEnabled ? 'bg-[#D97757]' : 'bg-[#DDD6C8]'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-[#FAF9F5] transition-transform ${
                          settings.soundEnabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#F1EDE4]">
                    <div className="flex items-center gap-2.5">
                      <Smartphone className="w-4 h-4 text-[#C15F3C]" />
                      <div>
                        <div className="text-[13.5px] font-medium text-[#141413]">按压触感震动反馈</div>
                        <div className="text-[11px] text-[#8C867C]">
                          支持设备触发物理震动（iOS Safari 自动用弹簧与微拟音补偿）
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ hapticsEnabled: !settings.hapticsEnabled })}
                      className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer ${
                        settings.hapticsEnabled ? 'bg-[#D97757]' : 'bg-[#DDD6C8]'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-[#FAF9F5] transition-transform ${
                          settings.hapticsEnabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

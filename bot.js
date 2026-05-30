const { Telegraf, Markup } = require('telegraf');
const api = require('./api');

const BOT_TOKEN = process.env.BOT_TOKEN;
if (!BOT_TOKEN) {
  console.error('Missing BOT_TOKEN env var');
  process.exit(1);
}

const bot = new Telegraf(BOT_TOKEN);

// ---------- helpers ----------
function stripHtml(str) {
  return str ? str.replace(/<[^>]*>/g, '') : '';
}

function chunkArray(arr, size) {
  const result = [];
  for (let i = 0; i < arr.length; i += size) result.push(arr.slice(i, i + size));
  return result;
}

const BROWSE_BTN = Markup.button.callback('📚 Browse Batches', 'batches:1');
const BACK_BTN = Markup.button.callback('◀ Back', 'start');

// ---------- /start ----------
bot.start(async (ctx) => {
  await ctx.replyWithMarkdown(
    `*🔥 Gloryfuel Bot*\n\nWelcome! Browse Next Toppers batches, subjects, and get lecture videos & PDFs directly.`,
    Markup.inlineKeyboard([[BROWSE_BTN]])
  );
});

// ---------- batches ----------
function buildBatchesKeyboard(batches, page, perPage = 8) {
  const totalPages = Math.ceil(batches.length / perPage);
  const start = (page - 1) * perPage;
  const slice = batches.slice(start, start + perPage);
  const buttons = slice.map(b => [
    Markup.button.callback(
      b.title.length > 40 ? b.title.slice(0, 40) + '…' : b.title,
      `batch:${b.id}`
    )
  ]);
  const nav = [];
  if (page > 1) nav.push(Markup.button.callback('⬅', `batches:${page - 1}`));
  nav.push(Markup.button.callback(`${page}/${totalPages}`, 'noop'));
  if (page < totalPages) nav.push(Markup.button.callback('➡', `batches:${page + 1}`));
  if (nav.length) buttons.push(nav);
  buttons.push([Markup.button.callback('🏠 Home', 'start')]);
  return Markup.inlineKeyboard(buttons);
}

bot.action(/batches:(\d+)/, async (ctx) => {
  const page = parseInt(ctx.match[1]);
  await ctx.answerCbQuery();
  const batches = await api.getBatches();
  if (!batches.length) return ctx.editMessageText('❌ No batches found.', { reply_markup: { inline_keyboard: [[BACK_BTN]] } });
  await ctx.editMessageText('📚 *Select a Batch:*', {
    parse_mode: 'Markdown',
    reply_markup: buildBatchesKeyboard(batches, page).reply_markup
  });
});

// ---------- batch selected → subjects ----------
bot.action(/batch:(.+)/, async (ctx) => {
  const batchId = ctx.match[1];
  await ctx.answerCbQuery();
  try {
    const subjects = await api.getSubjects(batchId);
    if (!subjects.length) {
      return ctx.editMessageText('❌ No subjects found.', {
        reply_markup: { inline_keyboard: [[BACK_BTN]] }
      });
    }
    const buttons = subjects.map(s => [
      Markup.button.callback(
        s.title.length > 40 ? s.title.slice(0, 40) + '…' : s.title,
        `folder:${batchId}:${s.entity_id}`
      )
    ]);
    buttons.push([Markup.button.callback('◀ Back to Batches', 'batches:1')]);
    await ctx.editMessageText('📖 *Select Subject:*', {
      parse_mode: 'Markdown',
      reply_markup: { inline_keyboard: buttons }
    });
  } catch (e) {
    await ctx.editMessageText('❌ Error loading subjects.', {
      reply_markup: { inline_keyboard: [[BACK_BTN]] }
    });
  }
});

// ---------- folder / content ----------
bot.action(/folder:(.+?):(.+)/, async (ctx) => {
  const [, batchId, folderId] = ctx.match;
  await ctx.answerCbQuery();
  try {
    const items = await api.getFolderContent(batchId, folderId);
    if (!items.length) {
      return ctx.editMessageText('📂 Empty folder.', {
        reply_markup: { inline_keyboard: [[Markup.button.callback('◀ Back', `batch:${batchId}`)]] }
      });
    }
    const buttons = items.map(item => {
      const label = item.title.length > 40 ? item.title.slice(0, 40) + '…' : item.title;
      if (item.type === 'folder') {
        return [Markup.button.callback(`📁 ${label}`, `folder:${batchId}:${item.entity_id}`)];
      }
      const ct = item.data && item.data.content_type;
      if (ct === 2) return [Markup.button.callback(`🎬 ${label}`, `video:${batchId}:${item.entity_id}`)];
      if (ct === 1) return [Markup.button.callback(`📄 ${label}`, `pdf:${batchId}:${item.entity_id}`)];
      return [Markup.button.callback(`❓ ${label}`, 'noop')];
    });
    buttons.push([Markup.button.callback('◀ Back', `batch:${batchId}`)]);
    await ctx.editMessageText('📂 *Select content:*', {
      parse_mode: 'Markdown',
      reply_markup: { inline_keyboard: buttons }
    });
  } catch (e) {
    await ctx.editMessageText('❌ Error loading content.', {
      reply_markup: { inline_keyboard: [[Markup.button.callback('◀ Back', `batch:${batchId}`)]] }
    });
  }
});

// ---------- video ----------
bot.action(/video:(.+?):(.+)/, async (ctx) => {
  const [, batchId, contentId] = ctx.match;
  await ctx.answerCbQuery('⏳ Fetching video…');
  try {
    const data = await api.getMediaUrl(contentId, batchId);
    if (!data || !data.file_url) {
      return ctx.editMessageText('❌ Video URL not available.', {
        reply_markup: { inline_keyboard: [[Markup.button.callback('◀ Back', `folder:${batchId}:0`)]] }
      });
    }
    const isHls = data.file_url.endsWith('.m3u8') || data.file_url.includes('.m3u8');
    if (isHls) {
      const mp4 = data.download_urls && data.download_urls.length
        ? data.download_urls[data.download_urls.length - 1].src || data.download_urls[0]
        : null;
      if (mp4) {
        await ctx.replyWithVideo(mp4, { caption: '🎬 Here is your lecture!' });
      } else {
        await ctx.reply(`🎬 Stream link (open in browser):\n${data.file_url}`);
      }
    } else {
      try {
        await ctx.replyWithVideo(data.file_url, { caption: '🎬 Here is your lecture!' });
      } catch {
        await ctx.reply(`🎬 Video link:\n${data.file_url}`);
      }
    }
  } catch (e) {
    console.error('Video error:', e?.message || e);
    await ctx.reply('❌ Failed to fetch video details.');
  }
});

// ---------- PDF ----------
bot.action(/pdf:(.+?):(.+)/, async (ctx) => {
  const [, batchId, contentId] = ctx.match;
  await ctx.answerCbQuery('⏳ Fetching PDF…');
  try {
    const data = await api.getMediaUrl(contentId, batchId);
    if (!data || !data.file_url) {
      return ctx.editMessageText('❌ PDF URL not available.', {
        reply_markup: { inline_keyboard: [[Markup.button.callback('◀ Back', `folder:${batchId}:0`)]] }
      });
    }
    await ctx.replyWithDocument(data.file_url, {
      caption: '📄 Here is your PDF!'
    });
  } catch (e) {
    await ctx.reply('❌ Failed to fetch PDF.');
  }
});

// ---------- home / noop ----------
bot.action('start', async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.editMessageText(
    `*🔥 Gloryfuel Bot*\n\nWelcome! Browse Next Toppers batches, subjects, and get lecture videos & PDFs directly.`,
    { parse_mode: 'Markdown', reply_markup: { inline_keyboard: [[BROWSE_BTN]] } }
  );
});

bot.action('noop', async (ctx) => ctx.answerCbQuery());

// ---------- launch ----------
bot.launch().then(() => console.log('🤖 Gloryfuel bot running…'));

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));

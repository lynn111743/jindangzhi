'use strict';
window.JDZBookCover = (() => {
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const BOOK_CHOP_SVG = `<svg viewBox="0 0 36 36" aria-hidden="true"><rect x="1.5" y="1.5" width="33" height="33" rx="2.5" fill="none" stroke="#b32d26" stroke-width="2.2"/><g fill="#b32d26" font-family="'STKaiti','KaiTi','楷体',serif" font-weight="700" font-size="13" text-anchor="middle"><text x="25" y="15.5">以</text><text x="25" y="30">戒</text><text x="11" y="15.5">为</text><text x="11" y="30">师</text></g></svg>`;
function render(a,color){
    const cover = a.cover || {};
    const labelTitle = cover.title || a.title.replace(/（.*?）/g, '').trim();
    const hasManualBreak = labelTitle.includes('\n');
    const labelRight = cover.labelPosition === 'left' ? '50%' : cover.labelPosition === 'center' ? '30.5%' : '11%';
    const lines = labelTitle.split('\n');
    const rawLen = Math.max(...lines.map(l => l.length));
    const len = Math.max(...lines.map(l => l.replace(/\s+/g, '').length));
    const lenCls = len > 9 ? ' len-long' : (len >= 7 ? ' len-mid' : (len === 6 ? ' len-6' : ''));
    const singleCls = hasManualBreak ? '' : ' single-col';
    let fontSize = [9,10,11,12,14,16,18,20].includes(cover.fontSize) ? cover.fontSize : null;
    let letterSpacing = [0,1,2,3.5].includes(cover.letterSpacing) ? cover.letterSpacing : null;
    if (!hasManualBreak && !fontSize && rawLen >= 12) {
      // 未手动分列的长书名按电脑版最小卡片高度(约176px宽)自动缩小字号，避免折出半截
      const spacing = letterSpacing ?? 0;
      fontSize = Math.max(8, Math.min(11, Math.floor(155 / rawLen - spacing)));
      if (letterSpacing === null) letterSpacing = 0;
    }
    const titleStyle = (fontSize ? 'font-size:' + fontSize + 'px;' : '') + (letterSpacing !== null ? 'letter-spacing:' + letterSpacing + 'px;' : '');
return `<div class="book-cover ${color || 'c4'}">
        <div class="book-label" style="right:${labelRight}">
          <div class="book-colophon">
            <span class="book-author">${esc(cover.author ?? '二部律师')}</span>
            <span class="book-chop" title="以戒为师">${BOOK_CHOP_SVG}</span>
          </div>
          <div class="book-title-col" style="align-items:${cover.align === 'top' ? 'flex-start' : cover.align === 'bottom' ? 'flex-end' : 'center'}"><span class="book-title-text${lenCls}${singleCls}" style="${titleStyle}">${esc(labelTitle).replace(/\n/g, '<br>')}</span></div>
        </div>
      </div>`;
}
return {render};
})();

'use strict';
window.JDZBookCover = (() => {
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const BOOK_CHOP_SVG = `<svg viewBox="0 0 36 36" aria-hidden="true"><rect x="1.5" y="1.5" width="33" height="33" rx="2.5" fill="none" stroke="#b32d26" stroke-width="2.2"/><g fill="#b32d26" font-family="'STKaiti','KaiTi','楷体',serif" font-weight="700" font-size="13" text-anchor="middle"><text x="25" y="15.5">以</text><text x="25" y="30">戒</text><text x="11" y="15.5">为</text><text x="11" y="30">师</text></g></svg>`;
function render(a,color){
    const cover = a.cover || {};
    const labelTitle = cover.title || a.title.replace(/（.*?）/g, '').trim();
    const labelRight = cover.labelPosition === 'left' ? '50%' : cover.labelPosition === 'center' ? '30.5%' : '11%';
    const titleStyle = ([12,14,16,18,20].includes(cover.fontSize) ? 'font-size:' + cover.fontSize + 'px;' : '') + ([0,1,2,3.5].includes(cover.letterSpacing) ? 'letter-spacing:' + cover.letterSpacing + 'px;' : '');
    const len = labelTitle.replace(/\s+/g, '').length;
    const lenCls = len > 9 ? ' len-long' : (len >= 7 ? ' len-mid' : (len === 6 ? ' len-6' : ''));
return `<div class="book-cover ${color || 'c4'}">
        <div class="book-label" style="right:${labelRight}">
          <div class="book-colophon">
            <span class="book-author">${esc(cover.author ?? '二部律师')}</span>
            <span class="book-chop" title="以戒为师">${BOOK_CHOP_SVG}</span>
          </div>
          <div class="book-title-col" style="align-items:${cover.align === 'top' ? 'flex-start' : cover.align === 'bottom' ? 'flex-end' : 'center'}"><span class="book-title-text${lenCls}" style="${titleStyle}">${esc(labelTitle).replace(/\n/g, '<br>')}</span></div>
        </div>
      </div>`;
}
return {render};
})();

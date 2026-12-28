<div class="search-header">
  <button type="button" class="search-icon" aria-label="搜索">{{ partial('_partials/header/magnifier.swig') }}</button>
  <input autocomplete="off" autocapitalize="off" autofocus maxlength="120"
         aria-label="搜索标题或正文" placeholder="搜索标题或正文" spellcheck="false"
         type="search" class="search-input">
  <button type="button" aria-label="关闭搜索" class="popup-btn-close">×</button>
</div>
<div id="search-result" aria-live="polite"></div>

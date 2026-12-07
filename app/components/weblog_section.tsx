import React, { useState } from "react";
import SxConfirmDialog from "~/components/sx_confirm_dialog";

const WEBLOG_URL = "https://blog.wind111.dev";

export default function WeblogSection(): React.ReactNode {
  const [confirmingWeblog, setConfirmingWeblog] = useState(false);

  const openWeblog = () => {
    window.open(WEBLOG_URL, "_blank", "noopener,noreferrer");
    setConfirmingWeblog(false);
  };

  return (
    <section id="blog" className="x-window weblog-window">
      <h2 className="x-titlebar"><span>BLOG.DIR</span><span>□</span></h2>
      <div className="file-header" aria-hidden="true">
        <span>FILENAME / DESCRIPTION</span><span>TYPE</span>
      </div>
      <article className="article-list weblog-list">
        <a
          href={WEBLOG_URL}
          onClick={(event) => {
            event.preventDefault();
            setConfirmingWeblog(true);
          }}
        >
          <h3>wind111 (つっつん) の実験場</h3>
          <p>
            個人ブログ (blog.wind111.dev) です。クリックすると確認画面が出て、外部サイトへ移動します。
          </p>
        </a>
      </article>
      {confirmingWeblog && (
        <SxConfirmDialog
          message="ブログに移動します。"
          onExecute={openWeblog}
          onCancel={() => setConfirmingWeblog(false)}
        />
      )}
    </section>
  );
}

import React, { useEffect, useState } from "react";
import SxConfirmDialog from "~/components/sx_confirm_dialog";

const WEBLOG_URL = "https://blog.wind111.dev";
const POSTS_JSON_URL = "https://blog.wind111.dev/posts.json";

type WeblogPost = {
  id: string;
  title: string;
  publishedAt: string;
  url: string;
};

export default function WeblogSection(): React.ReactNode {
  const [posts, setPosts] = useState<WeblogPost[] | null>(null);
  const [pendingUrl, setPendingUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(POSTS_JSON_URL)
      .then((response) => (response.ok ? response.json() : []))
      .then((data: WeblogPost[]) => {
        if (!cancelled) setPosts(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!cancelled) setPosts([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const requestOpen = (event: React.MouseEvent, url: string) => {
    event.preventDefault();
    setPendingUrl(url);
  };

  const openPending = () => {
    if (pendingUrl) window.open(pendingUrl, "_blank", "noopener,noreferrer");
    setPendingUrl(null);
  };

  return (
    <section id="blog" className="x-window weblog-window">
      <h2 className="x-titlebar"><span>BLOG.DIR</span><span>□</span></h2>
      <div className="file-header" aria-hidden="true">
        <span>FILENAME / DESCRIPTION</span><span>TYPE</span>
      </div>
      <article className="article-list weblog-list">
        {posts === null && (
          <a href={WEBLOG_URL} onClick={(event) => requestOpen(event, WEBLOG_URL)}>
            <h3>wind111 (つっつん) の実験場</h3>
            <p>記事一覧を読み込んでいます。</p>
          </a>
        )}
        {posts !== null && posts.length === 0 && (
          <a href={WEBLOG_URL} onClick={(event) => requestOpen(event, WEBLOG_URL)}>
            <h3>wind111 (つっつん) の実験場</h3>
            <p>
              個人ブログ (blog.wind111.dev) です。クリックすると確認画面が出て、外部サイトへ移動します。
            </p>
          </a>
        )}
        {posts?.map((post) => (
          <a
            key={post.id}
            href={post.url}
            onClick={(event) => requestOpen(event, post.url)}
          >
            <h3>{post.title}</h3>
            <p>{post.publishedAt.slice(0, 10)} / blog.wind111.dev</p>
          </a>
        ))}
      </article>
      {pendingUrl && (
        <SxConfirmDialog
          message="個人ブログを新しいタブで表示します。"
          onExecute={openPending}
          onCancel={() => setPendingUrl(null)}
        />
      )}
    </section>
  );
}

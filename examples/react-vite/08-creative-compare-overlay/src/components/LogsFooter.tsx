import React from "react";
import { type LogEntry } from "../types";

interface LogsFooterProps {
  isLogPanelVisible: boolean;
  setIsLogPanelVisible: (visible: boolean) => void;
  logs: LogEntry[];
  logFilter: "all" | "info" | "success" | "warning" | "error" | "event";
  setLogFilter: (filter: "all" | "info" | "success" | "warning" | "error" | "event") => void;
}

export const LogsFooter: React.FC<LogsFooterProps> = ({
  isLogPanelVisible,
  setIsLogPanelVisible,
  logs,
  logFilter,
  setLogFilter,
}) => {
  const filteredLogs = logs.filter((log) => {
    if (logFilter === "all") return true;
    return log.type === logFilter;
  });

  return (
    <footer className="app-footer">
      <div className="footer-status-tag border-right-divider">
        <span className="footer-badge-title">SYSTEM EVENT LOG DECK</span>
      </div>

      <div className="console-stream-wrapper">
        {isLogPanelVisible && (
          <div className="log-filter-bar">
            <button
              type="button"
              className={`filter-tag ${logFilter === "all" ? "active" : ""}`}
              onClick={() => setLogFilter("all")}
            >
              ALL
            </button>
            <button
              type="button"
              className={`filter-tag info ${logFilter === "info" ? "active" : ""}`}
              onClick={() => setLogFilter("info")}
            >
              INFO
            </button>
            <button
              type="button"
              className={`filter-tag success ${logFilter === "success" ? "active" : ""}`}
              onClick={() => setLogFilter("success")}
            >
              SUCCESS
            </button>
            <button
              type="button"
              className={`filter-tag event ${logFilter === "event" ? "active" : ""}`}
              onClick={() => setLogFilter("event")}
            >
              EVENTS
            </button>
            <button
              type="button"
              className={`filter-tag error ${logFilter === "error" ? "active" : ""}`}
              onClick={() => setLogFilter("error")}
            >
              ERRORS
            </button>
          </div>
        )}

        {isLogPanelVisible ? (
          filteredLogs.length > 0 ? (
            <div className="console-stream-scroller">
              {filteredLogs.map((log, index) => (
                <div key={index} className={`console-line ${log.type}`}>
                  <span className="log-time monospace">[{log.timestamp}]</span>
                  <span className="log-type-tag monospace">[{log.type.toUpperCase()}]</span>
                  <span className="log-message-content">{log.message}</span>
                </div>
              ))}
            </div>
          ) : (
            <span className="console-line empty">Console silent. System online.</span>
          )
        ) : (
          <div className="console-stream-scroller-collapsed">
            {logs.length > 0 ? (
              <div className={`console-line ${logs[0].type}`}>
                <span className="log-time monospace">[{logs[0].timestamp}]</span>
                <span className="log-type-tag monospace">[{logs[0].type.toUpperCase()}]</span>
                <span className="log-message-content">{logs[0].message}</span>
              </div>
            ) : (
              <span className="console-line empty">Console silent. System online.</span>
            )}
          </div>
        )}
      </div>

      <div className="console-panel-control border-left-divider">
        <button
          type="button"
          className="console-toggle-btn"
          onClick={() => setIsLogPanelVisible(!isLogPanelVisible)}
          title={isLogPanelVisible ? "Minimize console panel" : "Expand console panel"}
        >
          {isLogPanelVisible ? (
            <>
              <span>Hide Logs</span>
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
              >
                <polyline points="6 9 12 15 18 9"></polyline>
              </svg>
            </>
          ) : (
            <>
              <span>Show Logs ({logs.length})</span>
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
              >
                <polyline points="18 15 12 9 6 15"></polyline>
              </svg>
            </>
          )}
        </button>
      </div>
    </footer>
  );
};

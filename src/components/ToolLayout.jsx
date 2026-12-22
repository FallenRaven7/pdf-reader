import { Link } from 'react-router-dom';
import { ArrowLeft, Lock } from 'lucide-react';
import { useDesktop } from '../context/desktopStore';
import { getToolById } from '../data/tools';

export default function ToolLayout({ toolId, children }) {
  const tool = getToolById(toolId);
  const Icon = tool?.icon;
  const { isDesktop } = useDesktop();

  return (
    <section className="stack-lg">
      <div className="tool-header">
        <Link to="/" className="tool-back-link">
          <ArrowLeft size={16} />
          <span>Back to all tools</span>
        </Link>

        {tool && (
          <div className="tool-header-row">
            <div className="tool-title-group">
              <div
                className="tool-icon-wrap"
                style={{ '--tool-accent': tool.accent }}
              >
                {Icon && <Icon size={23} />}
              </div>
              <div>
                <h1 className="tool-title">{tool.title}</h1>
                <p className="tool-subtitle">{tool.description}</p>
              </div>
            </div>

            <div className="privacy-badge">
              <Lock size={13} />
              <span>
                {isDesktop ? 'Desktop Offline • Zero Uploads' : '100% Client-Side • Zero Uploads'}
              </span>
            </div>
          </div>
        )}
      </div>

      {children}
    </section>
  );
}

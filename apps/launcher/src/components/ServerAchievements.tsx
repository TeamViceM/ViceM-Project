import type { GameServer } from '../types/server';
import { qualify } from '../data/achievements';
import { useAchievements } from '../hooks/useAchievements';
import { AchievementTile } from './AchievementTile';

/**
 * The server card's Achievements block — right after What's inside · by the
 * owner: "N of M", then every tile with its name and condition beneath.
 * Earned is lit; locked is dimmed and says what earns it (a goal, not a
 * gap). Nothing for a server that publishes none.
 */
export function ServerAchievements({ server }: { server: GameServer }) {
  const { earned } = useAchievements();
  const list = server.achievements ?? [];
  if (list.length === 0) return null;
  const got = list.filter((a) => earned.has(qualify(server.id, a.id))).length;
  return (
    <div className="vm-ach-block">
      <div className="vm-detail-label">Achievements · {got} of {list.length}</div>
      <div className="vm-ach-grid">
        {list.map((a) => {
          const on = earned.has(qualify(server.id, a.id));
          return (
            <div key={a.id} className={`vm-ach-item${on ? '' : ' locked'}`}>
              <AchievementTile achievement={a} earned={on} size={36} />
              <div className="vm-ach-text">
                <div className="vm-ach-name">{a.name}</div>
                <div className="vm-ach-desc">{a.description}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

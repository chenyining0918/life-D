import { useEffect, useState } from 'react';
import { supabase } from './lib/supabase';

type Pause = { from: string; to?: string };
type Log = {
  id: string;
  label: string;
  start_at: string;
  end_at: string | null;
  pauses: Pause[];
  updated_at: string;
};

// 图表数据类型
type ChartDataItem = {
  label: string;
  value: number;
};

// 图表组件Props类型
interface BarChartProps {
  data: ChartDataItem[];
  width?: number;
  height?: number;
}

interface PieChartProps {
  data: ChartDataItem[];
  width?: number;
  height?: number;
}

// 简单的图表组件
const BarChart = ({ data, width = 400, height = 200 }: BarChartProps) => {
  const maxValue = Math.max(...data.map(item => item.value), 1); // 避免除以0
  const barWidth = width / data.length;

  return (
    <div style={{ width, height, border: '1px solid #ccc', padding: '10px', margin: '10px 0' }}>
      <h4>时间分布 (分钟)</h4>
      <svg width={width} height={height}>
        {data.map((item, index) => {
          const barHeight = (item.value / maxValue) * (height - 30);
          return (
            <g key={index}>
              <rect
                x={index * barWidth + 5}
                y={height - barHeight - 20}
                width={barWidth - 10}
                height={barHeight}
                fill="#4caf50"
              />
              <text
                x={index * barWidth + barWidth / 2}
                y={height - 5}
                textAnchor="middle"
                fontSize="10"
              >
                {item.label.length > 5 ? item.label.substring(0, 5) + '...' : item.label}
              </text>
              <text
                x={index * barWidth + barWidth / 2}
                y={height - barHeight - 25}
                textAnchor="middle"
                fontSize="10"
              >
                {Math.round(item.value)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

const PieChart = ({ data, width = 300, height = 200 }: PieChartProps) => {
  const total = data.reduce((sum, item) => sum + item.value, 0);
  if (total === 0) {
    return (
      <div style={{ width, height: height + 50, border: '1px solid #ccc', padding: '10px', margin: '10px 0' }}>
        <h4>时间占比</h4>
        <div style={{ textAlign: 'center', padding: '20px' }}>暂无数据</div>
      </div>
    );
  }

  let startAngle = 0;
  const radius = Math.min(width, height) / 2 - 10;
  const colors = ['#4caf50', '#2196f3', '#ff9800', '#f44336', '#9c27b0', '#607d8b'];

  return (
    <div style={{ width, height: height + 50, border: '1px solid #ccc', padding: '10px', margin: '10px 0' }}>
      <h4>时间占比</h4>
      <svg width={width} height={height}>
        <g transform={`translate(${width / 2}, ${height / 2})`}>
          {data.map((item, index) => {
            const sliceAngle = (item.value / total) * 2 * Math.PI;
            const endAngle = startAngle + sliceAngle;
            
            // 计算饼图扇形的路径
            const x1 = radius * Math.sin(startAngle);
            const y1 = -radius * Math.cos(startAngle);
            const x2 = radius * Math.sin(endAngle);
            const y2 = -radius * Math.cos(endAngle);
            
            const largeArcFlag = sliceAngle > Math.PI ? 1 : 0;
            
            const pathData = [
              `M 0 0`,
              `L ${x1} ${y1}`,
              `A ${radius} ${radius} 0 ${largeArcFlag} 1 ${x2} ${y2}`,
              `Z`
            ].join(' ');
            
            const currentStart = startAngle;
            startAngle = endAngle;
            
            // 计算标签位置
            const labelAngle = currentStart + sliceAngle / 2;
            const labelRadius = radius * 0.7;
            const labelX = labelRadius * Math.sin(labelAngle);
            const labelY = -labelRadius * Math.cos(labelAngle);
            
            return (
              <g key={index}>
                <path d={pathData} fill={colors[index % colors.length]} />
                <text x={labelX} y={labelY} textAnchor="middle" fontSize="10" fill="white">
                  {Math.round((item.value / total) * 100)}%
                </text>
              </g>
            );
          })}
        </g>
      </svg>
      <div style={{ fontSize: '12px', marginTop: '10px' }}>
        {data.map((item, index) => (
          <div key={index} style={{ display: 'flex', alignItems: 'center', margin: '5px 0' }}>
            <div
              style={{
                width: '12px',
                height: '12px',
                backgroundColor: colors[index % colors.length],
                marginRight: '5px'
              }}
            ></div>
            <span>
              {item.label}: {Math.round(item.value)}分钟 (
              {Math.round((item.value / total) * 100)}%)
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export default function TimeLog() {
  const [logs, setLogs] = useState<Log[]>([]);
  const [label, setLabel] = useState('');
  const [activeTab, setActiveTab] = useState('tracker');
  const [now, setNow] = useState(Date.now());

  // 每秒更新一次当前时间，用于实时计时
  useEffect(() => {
    const interval = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  /* 实时订阅 */
  useEffect(() => {
    const channel = supabase
      .channel('time_logs')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'time_logs' }, refresh)
      .subscribe();

    refresh();
    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  async function refresh() {
    const { data, error } = await supabase
      .from('time_logs')
      .select('*')
      .order('start_at', { ascending: false });
    if (!error) setLogs(data || []);
  }

  /* 新增任务 */
  async function start() {
    if (!label.trim()) return;
    await supabase.from('time_logs').insert({
      label,
      pauses: [],
      start_at: new Date().toISOString()
    });
    setLabel('');
  }

  /* 暂停 / 继续 / 结束 */
  async function pause(id: string) {
    const log = logs.find((l) => l.id === id);
    if (!log) return;

    const newPauses = [...log.pauses, { from: new Date().toISOString() }];
    const { error } = await supabase
      .from('time_logs')
      .update({ pauses: newPauses })
      .eq('id', id);

    if (error) console.error('pause error', error);
    else refresh();
  }

  async function resume(id: string) {
    const log = logs.find((l) => l.id === id);
    if (!log) return;

    const pauses = [...log.pauses];
    const last = pauses[pauses.length - 1];
    if (last && !last.to) {
      last.to = new Date().toISOString();
    }
    const { error } = await supabase
      .from('time_logs')
      .update({ pauses })
      .eq('id', id);

    if (error) console.error('resume error', error);
    else refresh();
  }

  async function finish(id: string) {
    const log = logs.find((l) => l.id === id);
    if (!log) return;

    const pauses = [...log.pauses];
    const last = pauses[pauses.length - 1];
    if (last && !last.to) last.to = new Date().toISOString();

    const { error } = await supabase
      .from('time_logs')
      .update({
        end_at: new Date().toISOString(),
        pauses: pauses,
      })
      .eq('id', id);

    if (error) console.error('finish error', error);
    else refresh();
  }

  async function del(id: string) {
    if (!window.confirm('确定删除?')) return;
    await supabase.from('time_logs').delete().eq('id', id);
  }

  /* 计算已用秒数 */
  const elapsedSeconds = (log: Log) => {
    const endTime = log.end_at ? new Date(log.end_at).getTime() : now;
    const startTime = new Date(log.start_at).getTime();
    
    // 总时间（从开始到结束/现在）
    let total = endTime - startTime;
    
    // 减去所有暂停时间段
    log.pauses.forEach((p) => {
      const pauseStart = new Date(p.from).getTime();
      const pauseEnd = p.to ? new Date(p.to).getTime() : now;
      total -= (pauseEnd - pauseStart);
    });
    
    return Math.floor(total / 1000);
  };

  /* 格式化 */
  const fmt = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    
    if (h > 0) return `${h}h ${m}m ${s}s`;
    if (m > 0) return `${m}m ${s}s`;
    return `${s}s`;
  };

  /* 仪表盘数据分析 */
  const getDashboardData = () => {
    // 按天分组数据
    const dailyData: Record<string, { total: number; tasks: Array<{label: string; time: number; start: string; end: string}> }> = {};
    // 按任务标签分组数据
    const taskData: Record<string, number> = {};
    
    logs.forEach(log => {
      const date = new Date(log.start_at);
      const dayKey = date.toLocaleDateString('zh-CN', { 
        year: 'numeric', 
        month: 'short', 
        day: 'numeric',
        weekday: 'short'
      });
      
      const timeSpent = elapsedSeconds(log) / 60; // 转换为分钟
      
      // 更新每日数据
      if (!dailyData[dayKey]) {
        dailyData[dayKey] = { total: 0, tasks: [] };
      }
      dailyData[dayKey].total += timeSpent;
      dailyData[dayKey].tasks.push({ 
        label: log.label, 
        time: timeSpent,
        start: new Date(log.start_at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
        end: log.end_at ? new Date(log.end_at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) : '进行中'
      });
      
      // 更新任务数据
      if (!taskData[log.label]) {
        taskData[log.label] = 0;
      }
      taskData[log.label] += timeSpent;
    });
    
    // 转换为图表数据格式
    const chartData: ChartDataItem[] = Object.entries(taskData)
      .filter(([_, value]) => value > 0)
      .map(([label, value]) => ({ label, value: Math.round(value) }))
      .sort((a, b) => b.value - a.value);
    
    return { dailyData, chartData };
  };

  const { dailyData, chartData } = getDashboardData();

  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2>时间追踪</h2>
        <div style={{ display: 'flex', gap: '10px' }}>
          <button 
            onClick={() => setActiveTab('tracker')} 
            style={{ 
              fontWeight: activeTab === 'tracker' ? 'bold' : 'normal',
              backgroundColor: activeTab === 'tracker' ? '#4caf50' : '#f0f0f0',
              color: activeTab === 'tracker' ? 'white' : 'black'
            }}
          >
            时间追踪
          </button>
          <button 
            onClick={() => setActiveTab('dashboard')} 
            style={{ 
              fontWeight: activeTab === 'dashboard' ? 'bold' : 'normal',
              backgroundColor: activeTab === 'dashboard' ? '#4caf50' : '#f0f0f0',
              color: activeTab === 'dashboard' ? 'white' : 'black'
            }}
          >
            数据分析
          </button>
        </div>
      </div>
      

      {activeTab === 'tracker' ? (
        <>
          <div style={{ display: 'flex', gap: 8, marginBottom: '20px' }}>
            <input
              style={{ flex: 1, padding: '8px', border: '1px solid #ddd', borderRadius: '4px' }}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="输入任务名称"
              onKeyPress={(e) => e.key === 'Enter' && start()}
            />
            <button 
              onClick={start}
              style={{ padding: '8px 16px', backgroundColor: '#4caf50', color: 'white', border: 'none', borderRadius: '4px' }}
            >
              开始
            </button>
          </div>

          <ul style={{ listStyle: 'none', padding: 0 }}>
            {logs.map((log) => {
              const sec = elapsedSeconds(log);
              const running = !log.end_at && log.pauses.every(p => p.to);
              const paused = !log.end_at && !running;

              return (
                <li
                  key={log.id}
                  style={{
                    border: '1px solid #ddd',
                    padding: '16px',
                    marginBottom: '12px',
                    borderRadius: '8px',
                    backgroundColor: running ? '#f0f9ff' : (paused ? '#fff4e6' : '#f8f9fa')
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: '18px' }}>{log.label}</strong>
                    <span style={{ 
                      fontSize: '14px', 
                      color: running ? '#28a745' : (paused ? '#ff9800' : '#6c757d'),
                      fontWeight: 'bold'
                    }}>
                      {running ? '进行中' : (paused ? '已暂停' : '已完成')}
                    </span>
                  </div>
                  
                  <div style={{ fontSize: '14px', color: '#666', margin: '8px 0' }}>
                    <div>开始：{new Date(log.start_at).toLocaleString('zh-CN')}</div>
                    {log.end_at && <div>结束：{new Date(log.end_at).toLocaleString('zh-CN')}</div>}
                    <div>用时：{fmt(sec)}</div>
                  </div>

                  <div style={{ marginTop: '12px' }}>
                    {running && (
                      <>
                        <button 
                          onClick={() => pause(log.id)}
                          style={{ marginRight: '8px', padding: '6px 12px', backgroundColor: '#ff9800', color: 'white', border: 'none', borderRadius: '4px' }}
                        >
                          暂停
                        </button>
                        <button 
                          onClick={() => finish(log.id)}
                          style={{ padding: '6px 12px', backgroundColor: '#28a745', color: 'white', border: 'none', borderRadius: '4px' }}
                        >
                          结束
                        </button>
                      </>
                    )}
                    {paused && (
                      <>
                        <button 
                          onClick={() => resume(log.id)}
                          style={{ marginRight: '8px', padding: '6px 12px', backgroundColor: '#2196f3', color: 'white', border: 'none', borderRadius: '4px' }}
                        >
                          继续
                        </button>
                        <button 
                          onClick={() => finish(log.id)}
                          style={{ padding: '6px 12px', backgroundColor: '#28a745', color: 'white', border: 'none', borderRadius: '4px' }}
                        >
                          结束
                        </button>
                      </>
                    )}
                    {log.end_at && (
                      <span style={{ color: 'green', fontWeight: 'bold' }}>✅ 已完成</span>
                    )}
                    <button 
                      onClick={() => del(log.id)}
                      style={{ marginLeft: '12px', padding: '6px 12px', backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '4px' }}
                    >
                      删除
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <div>
          <h3 style={{ marginBottom: '20px', color: '#2c3e50' }}>时间分析仪表盘</h3>
          
          <div style={{ 
            display: 'flex', 
            flexDirection: 'column', 
            alignItems: 'center', 
            gap: '30px', 
            marginBottom: '40px',
            padding: '20px',
            backgroundColor: '#f8f9fa',
            borderRadius: '12px',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ 
              display: 'flex', 
              flexWrap: 'wrap', 
              justifyContent: 'center', 
              gap: '40px',
              width: '100%'
            }}>
              <div style={{ 
                display: 'flex', 
                flexDirection: 'column', 
                alignItems: 'center',
                minWidth: '400px'
              }}>
                <BarChart data={chartData} width={450} height={250} />
              </div>
              
              <div style={{ 
                display: 'flex', 
                flexDirection: 'column', 
                alignItems: 'center',
                minWidth: '350px'
              }}>
                <PieChart data={chartData} width={320} height={250} />
              </div>
            </div>
            
            {chartData.length > 0 && (
              <div style={{ 
                backgroundColor: 'white', 
                padding: '15px', 
                borderRadius: '8px',
                width: '100%',
                maxWidth: '800px',
                boxShadow: '0 1px 4px rgba(0,0,0,0.1)'
              }}>
                <h4 style={{ margin: '0 0 12px 0', color: '#34495e' }}>任务时间统计</h4>
                <div style={{ 
                  display: 'grid', 
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', 
                  gap: '10px' 
                }}>
                  {chartData.map((item, index) => (
                    <div key={index} style={{ 
                      display: 'flex', 
                      alignItems: 'center',
                      padding: '8px',
                      backgroundColor: '#f8f9fa',
                      borderRadius: '6px'
                    }}>
                      <div
                        style={{
                          width: '12px',
                          height: '12px',
                          backgroundColor: ['#4caf50', '#2196f3', '#ff9800', '#f44336', '#9c27b0', '#607d8b'][index % 6],
                          marginRight: '8px',
                          borderRadius: '2px'
                        }}
                      ></div>
                      <span style={{ fontSize: '14px', fontWeight: '500' }}>
                        {item.label}: <strong>{Math.round(item.value)}分钟</strong>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          
          <div style={{ 
            marginTop: '30px',
            padding: '20px',
            backgroundColor: 'white',
            borderRadius: '12px',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <h3 style={{ margin: '0 0 20px 0', color: '#2c3e50' }}>每日时间使用详情</h3>
            {Object.keys(dailyData).length === 0 ? (
              <div style={{ 
                textAlign: 'center', 
                padding: '40px', 
                color: '#7f8c8d',
                backgroundColor: '#f8f9fa',
                borderRadius: '8px'
              }}>
                <p style={{ margin: 0, fontSize: '16px' }}>暂无数据，开始记录你的时间吧！</p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                {Object.entries(dailyData)
                  .sort(([a], [b]) => new Date(b.split(' ')[0]) > new Date(a.split(' ')[0]) ? 1 : -1)
                  .map(([date, data]) => (
                    <div key={date} style={{ 
                      border: '1px solid #e9ecef', 
                      padding: '20px', 
                      borderRadius: '10px',
                      backgroundColor: '#ffffff'
                    }}>
                      <div style={{ 
                        display: 'flex', 
                        justifyContent: 'space-between', 
                        alignItems: 'center',
                        marginBottom: '16px',
                        paddingBottom: '12px',
                        borderBottom: '2px solid #f1f3f4'
                      }}>
                        <h4 style={{ 
                          margin: '0', 
                          color: '#2c3e50',
                          fontSize: '18px',
                          fontWeight: '600'
                        }}>
                          {date}
                        </h4>
                        <span style={{ 
                          fontWeight: 'bold', 
                          color: '#27ae60',
                          fontSize: '16px',
                          backgroundColor: '#e8f5e8',
                          padding: '6px 12px',
                          borderRadius: '20px'
                        }}>
                          总计: {Math.round(data.total)}分钟
                        </span>
                      </div>
                      
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        {data.tasks.map((task, i) => (
                          <div key={i} style={{ 
                            display: 'flex', 
                            justifyContent: 'space-between', 
                            alignItems: 'center',
                            padding: '12px',
                            backgroundColor: i % 2 === 0 ? '#f8f9fa' : '#ffffff',
                            borderRadius: '8px',
                            transition: 'background-color 0.2s ease'
                          }}>
                            <div style={{ flex: 1 }}>
                              <strong style={{ color: '#2c3e50', fontSize: '15px' }}>{task.label}</strong>
                              <div style={{ fontSize: '13px', color: '#7f8c8d', marginTop: '4px' }}>
                                🕒 {task.start} - {task.end}
                              </div>
                            </div>
                            <span style={{ 
                              fontWeight: '600', 
                              color: '#2980b9',
                              minWidth: '80px',
                              textAlign: 'right'
                            }}>
                              {Math.round(task.time)}分钟
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )}

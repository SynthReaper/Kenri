module github.com/SynthReaper/Kenri/tools

go 1.23

require (
    github.com/SynthReaper/Kenri/packages/engine v0.0.0
    github.com/SynthReaper/Kenri/apps/monitor v0.0.0
)

replace github.com/SynthReaper/Kenri/packages/engine => ../packages/engine

replace github.com/SynthReaper/Kenri/apps/monitor => ../apps/monitor
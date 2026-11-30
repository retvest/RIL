class Ril < Formula
  desc "Seatbelt for AI coding agents: checks every tool call against plain-English laws"
  homepage "https://github.com/retvest/RIL"
  version "0.4.2"
  license :cannot_represent

  on_macos do
    on_arm do
      url "https://github.com/retvest/RIL/releases/download/v#{version}/ril-#{version}-aarch64-apple-darwin.tar.gz"
      sha256 "b8e44a06ae5b9ede85171597a1e094c6689be7652153a8aa63cc13b27b1cd16e"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/retvest/RIL/releases/download/v#{version}/ril-#{version}-aarch64-unknown-linux-gnu.tar.gz"
      sha256 "54f9ca7df20648467f7c57c796373892661fd137eaf43cefe0754e4f1ac81381"
    end
    on_intel do
      url "https://github.com/retvest/RIL/releases/download/v#{version}/ril-#{version}-x86_64-unknown-linux-gnu.tar.gz"
      sha256 "21ee37aba325c34cfe9bd91b138cae511072c99834ac85e67e4327ad06bd3057"
    end
  end

  def install
    bin.install "ril"
  end

  def caveats
    <<~EOS
      Turn the seatbelt on in a project:
        cd your-project && ril seatbelt install --agent claude-code
    EOS
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/ril --version")
  end
end
